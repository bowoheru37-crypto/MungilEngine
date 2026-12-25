package ai.mungil.engine

import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine

/** One JNI boundary for the pinned, CPU-only llama.cpp Android build. */
internal object LlamaCppNative {
    val isAvailable: Boolean = try {
        System.loadLibrary("mungil_llama_jni")
        true
    } catch (_: LinkageError) {
        false
    }

    external fun nativeCreate(): Long
    external fun nativeLoad(handle: Long, modelPathUtf8: ByteArray, contextTokens: Int, threads: Int): Boolean
    external fun nativeGenerate(
        handle: Long,
        systemUtf8: ByteArray,
        promptUtf8: ByteArray,
        maxOutputTokens: Int,
        temperature: Float,
        seed: Int
    ): ByteArray?
    external fun nativeResetCancellation(handle: Long)
    external fun nativeCancel(handle: Long)
    external fun nativeClose(handle: Long)
    external fun nativeVersion(): String
}

/**
 * In-process GGUF backend. Model paths are obtained only from LocalModelStore
 * after manifest, GGUF header, size and SHA-256 verification.
 */
class LlamaCppJniBackend(
    private val store: AndroidLocalModelStore,
    private val modelId: String,
    private val contextTokens: Int = 1_024,
    private val threads: Int = 2
) : LocalLlmBackend {
    override val id: String = "llama.cpp-jni-cpu"

    private val handle = AtomicLong(0L)
    private val loadMutex = Mutex()
    private val inferenceMutex = Mutex()
    private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val seedCounter = AtomicInteger((System.nanoTime() xor modelId.hashCode().toLong()).toInt())

    init {
        require(modelId.isNotBlank() && modelId.length <= 256 && modelId.none { it.isISOControl() }) {
            "Local model id is invalid."
        }
        require(contextTokens in 256..4_096) { "Local context must stay within 256..4096 tokens." }
        require(threads in 1..4) { "CPU thread budget must stay within 1..4 threads." }
    }

    override suspend fun probe(): Boolean = loadMutex.withLock {
        if (!LlamaCppNative.isAvailable) return@withLock false
        if (handle.get() != 0L) return@withLock true

        val modelRecord = store.findModel(modelId) ?: return@withLock false
        if (!store.hasSafeMemoryBudget(modelRecord.sizeBytes)) return@withLock false
        val modelFile = store.verifiedModelFile(modelId) ?: return@withLock false
        val nativeHandle = try {
            LlamaCppNative.nativeCreate()
        } catch (_: LinkageError) {
            return@withLock false
        }
        if (nativeHandle == 0L) return@withLock false
        handle.set(nativeHandle)

        val loaded = try {
            loadNativeModel(nativeHandle, modelFile.absolutePath.encodeToByteArray())
        } catch (cancelled: CancellationException) {
            closeNativeHandle()
            throw cancelled
        } catch (_: Exception) {
            false
        } catch (_: LinkageError) {
            false
        }
        if (!loaded) closeNativeHandle()
        loaded
    }

    override suspend fun generate(request: LocalLlmRequest): String = inferenceMutex.withLock {
        val nativeHandle = handle.get()
        if (nativeHandle == 0L) throw IllegalStateException("No verified local GGUF model is loaded.")
        val output = generateNative(
            nativeHandle,
            request.systemInstruction.encodeToByteArray(),
            request.prompt.encodeToByteArray(),
            request.maxOutputTokens,
            request.temperature.toFloat(),
            seedCounter.getAndIncrement()
        ) ?: throw CancellationException("Local llama.cpp inference was cancelled.")
        output.decodeToString()
    }

    override fun cancel() {
        val nativeHandle = handle.get()
        if (nativeHandle != 0L && LlamaCppNative.isAvailable) {
            runCatching { LlamaCppNative.nativeCancel(nativeHandle) }
        }
    }

    override suspend fun close() {
        // Cancel first, then wait for any in-flight JNI generation to leave the
        // native call before freeing its handle. This prevents use-after-free.
        cancel()
        inferenceMutex.withLock {
            loadMutex.withLock { closeNativeHandle() }
        }
    }

    private suspend fun loadNativeModel(nativeHandle: Long, path: ByteArray): Boolean =
        suspendCancellableCoroutine { continuation ->
            val gate = Any()
            var cancelled = false
            var started = false
            val task = ioScope.launch {
                synchronized(gate) {
                    if (cancelled || !continuation.isActive) return@launch
                    LlamaCppNative.nativeResetCancellation(nativeHandle)
                    started = true
                }
                try {
                    val result = LlamaCppNative.nativeLoad(nativeHandle, path, contextTokens, threads)
                    if (continuation.isActive) continuation.resume(result)
                } catch (error: Throwable) {
                    if (continuation.isActive) continuation.resumeWithException(error)
                }
            }
            continuation.invokeOnCancellation {
                synchronized(gate) {
                    cancelled = true
                    if (started) LlamaCppNative.nativeCancel(nativeHandle)
                }
                task.cancel()
            }
        }

    private suspend fun generateNative(
        nativeHandle: Long,
        system: ByteArray,
        prompt: ByteArray,
        maxOutputTokens: Int,
        temperature: Float,
        seed: Int
    ): ByteArray? = suspendCancellableCoroutine { continuation ->
        val gate = Any()
        var cancelled = false
        var started = false
        val task = ioScope.launch {
            synchronized(gate) {
                if (cancelled || !continuation.isActive) return@launch
                LlamaCppNative.nativeResetCancellation(nativeHandle)
                started = true
            }
            try {
                val result = LlamaCppNative.nativeGenerate(
                    nativeHandle, system, prompt, maxOutputTokens, temperature, seed
                )
                if (continuation.isActive) continuation.resume(result)
            } catch (error: Throwable) {
                if (continuation.isActive) continuation.resumeWithException(error)
            }
        }
        continuation.invokeOnCancellation {
            synchronized(gate) {
                cancelled = true
                if (started) LlamaCppNative.nativeCancel(nativeHandle)
            }
            task.cancel()
        }
    }

    private fun closeNativeHandle() {
        val nativeHandle = handle.getAndSet(0L)
        if (nativeHandle != 0L && LlamaCppNative.isAvailable) {
            runCatching { LlamaCppNative.nativeClose(nativeHandle) }
        }
    }
}
