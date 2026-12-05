package com.example.engine

import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.FutureTask

/** Reads one asset on a worker and must honor the supplied maximum byte count. */
fun interface AssetStreamReader {
    fun read(key: String, maxBytes: Long): ByteArray?
}

/** Result payload ownership transfers to the listener; callbacks execute on a worker thread. */
data class AssetStreamResult(
    val request: AssetStreamRequest,
    val payload: ByteArray?,
    val error: String?
) {
    val succeeded: Boolean get() = payload != null && error == null
}

fun interface AssetStreamResultListener {
    fun onResult(result: AssetStreamResult)
}

/**
 * RUN85 worker adapter for the bounded scheduling queue.
 *
 * Only requests admitted by BoundedAssetStreamingQueue are submitted. The
 * executor therefore has at most maxInFlight submitted tasks, and every
 * completion/cancellation releases its reservation exactly once. A cancelled
 * worker that ignores interruption cannot publish stale data because delivery
 * is guarded by the request token, not merely by its reusable key.
 */
class BoundedAssetStreamingWorkerPool(
    private val queue: BoundedAssetStreamingQueue,
    private val reader: AssetStreamReader,
    private val listener: AssetStreamResultListener,
    workerCount: Int = 2,
    private val executor: ExecutorService = Executors.newFixedThreadPool(workerCount.coerceIn(1, 4))
) : AutoCloseable {
    private class Token(val request: AssetStreamRequest) {
        var future: Future<*>? = null
    }

    private val tokens = HashMap<String, Token>()
    private var closed = false

    /** Starts as many queued requests as the queue's in-flight and byte limits allow. */
    @Synchronized
    fun pump(): Int {
        if (closed) return 0
        var submitted = 0
        while (true) {
            val request = queue.takeNext() ?: break
            val token = Token(request)
            tokens[request.key] = token
            val task = FutureTask {
                process(token)
            }
            token.future = task
            try {
                executor.execute(task)
                submitted++
            } catch (failure: RuntimeException) {
                tokens.remove(request.key)
                queue.cancel(request.key)
                notifySafely(AssetStreamResult(request, null, "Worker executor rejected the request."))
            }
        }
        return submitted
    }

    /** Cancels queued or active work. An interrupted worker must still pass token validation. */
    @Synchronized
    fun cancel(key: String): Boolean {
        val token = tokens.remove(key)
        token?.future?.cancel(true)
        val queueCancelled = queue.cancel(key)
        return token != null || queueCancelled
    }

    /** Invalidates all work for a scene generation and prevents stale callbacks. */
    @Synchronized
    fun cancelSceneEpoch(sceneEpoch: Long): Int {
        if (sceneEpoch < 0L) return 0
        val staleKeys = tokens.values
            .filter { it.request.sceneEpoch == sceneEpoch }
            .map { it.request.key }
        for (key in staleKeys) {
            tokens.remove(key)?.future?.cancel(true)
        }
        return queue.cancelSceneEpoch(sceneEpoch)
    }

    private fun process(token: Token) {
        val request = token.request
        var payload: ByteArray? = null
        var error: String? = null
        try {
            val loaded = reader.read(request.key, request.estimatedBytes)
                ?: throw IllegalStateException("Asset source returned no data.")
            if (loaded.size.toLong() > request.estimatedBytes) {
                throw IllegalArgumentException("Asset exceeded its reserved byte estimate.")
            }
            payload = loaded
        } catch (failure: Exception) {
            if (failure is InterruptedException) Thread.currentThread().interrupt()
            error = (failure.message ?: "Asset read failed.").take(256)
        } catch (fatal: Throwable) {
            // Errors such as OutOfMemoryError must not strand an active byte
            // reservation or a token forever. Do only bounded, allocation-free
            // bookkeeping here, then preserve the fatal failure for diagnostics.
            synchronized(this) {
                if (tokens[request.key] === token) {
                    tokens.remove(request.key)
                    queue.cancel(request.key)
                }
            }
            throw fatal
        }

        val shouldDeliver = synchronized(this) {
            if (closed || tokens[request.key] !== token) {
                false
            } else {
                tokens.remove(request.key)
                val actualBytes = payload?.size?.toLong() ?: 0L
                if (!queue.complete(request.key, actualBytes)) {
                    // Oversized or otherwise invalid completions must not leak reservations.
                    queue.cancel(request.key)
                    payload = null
                    if (error == null) error = "Asset completion violated its reservation."
                }
                true
            }
        }

        if (shouldDeliver) notifySafely(AssetStreamResult(request, payload, error))
        pump()
    }

    private fun notifySafely(result: AssetStreamResult) {
        try {
            listener.onResult(result)
        } catch (_: Exception) {
            // Listener failures must not strand queue reservations or worker capacity.
        }
    }

    @Synchronized
    override fun close() {
        if (closed) return
        closed = true
        tokens.values.forEach { it.future?.cancel(true) }
        tokens.clear()
        queue.clear()
        executor.shutdownNow()
    }
}
