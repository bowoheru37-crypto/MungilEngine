package com.example.engine

/** Priority-ordered, byte-budgeted request descriptor for asynchronous asset loading. */
data class AssetStreamRequest(
    val key: String,
    val sceneEpoch: Long,
    val estimatedBytes: Long,
    val priority: Int,
    val lod: Int
) {
    fun isValid(maxSingleAssetBytes: Long): Boolean =
        key.isNotBlank() && key.length <= 128 &&
            sceneEpoch >= 0L &&
            estimatedBytes in 1L..maxSingleAssetBytes &&
            priority in -8..8 &&
            lod in 0..8
}

/**
 * Bounded control-plane queue for RUN85 asset streaming.
 *
 * This class schedules work only: file/network reads, decompression and GPU uploads
 * must execute on dedicated workers/staging callbacks, never on render/audio threads.
 * Queue and in-flight reservations share one hard byte budget.
 */
class BoundedAssetStreamingQueue(
    private val maxPending: Int = 64,
    private val maxInFlight: Int = 4,
    private val maxReservedBytes: Long = 32L * 1024L * 1024L,
    private val maxSingleAssetBytes: Long = 8L * 1024L * 1024L
) {
    private val pending: Array<AssetStreamRequest?>
    private val active: Array<AssetStreamRequest?>
    private val sequence: LongArray
    private var nextSequence = 1L
    private var pendingCount = 0
    private var activeCount = 0
    private var reservedBytes = 0L

    init {
        require(maxPending in 1..256)
        require(maxInFlight in 1..16)
        require(maxReservedBytes > 0L)
        require(maxSingleAssetBytes in 1L..maxReservedBytes)
        pending = arrayOfNulls(maxPending)
        active = arrayOfNulls(maxInFlight)
        sequence = LongArray(maxPending)
    }

    val queuedCount: Int get() = pendingCount
    val inFlightCount: Int get() = activeCount
    val bytesReserved: Long get() = reservedBytes

    @Synchronized
    fun enqueue(request: AssetStreamRequest): Boolean {
        if (!request.isValid(maxSingleAssetBytes) ||
            pendingCount >= maxPending ||
            request.estimatedBytes > maxReservedBytes - reservedBytes ||
            containsKey(request.key)) return false
        pending[pendingCount] = request
        sequence[pendingCount] = nextSequence
        nextSequence = if (nextSequence == Long.MAX_VALUE) 1L else nextSequence + 1L
        pendingCount++
        reservedBytes += request.estimatedBytes
        return true
    }

    /** Returns the highest-priority request; FIFO order breaks equal-priority ties. */
    @Synchronized
    fun takeNext(): AssetStreamRequest? {
        if (activeCount >= maxInFlight || pendingCount == 0) return null
        var best = 0
        for (i in 1 until pendingCount) {
            val candidate = pending[i] ?: continue
            val selected = pending[best] ?: continue
            if (candidate.priority > selected.priority ||
                (candidate.priority == selected.priority && sequence[i] < sequence[best])) {
                best = i
            }
        }
        val request = pending[best] ?: return null
        val activeSlot = active.indexOfFirst { it == null }
        if (activeSlot < 0) return null
        active[activeSlot] = request
        activeCount++
        removePendingAt(best)
        return request
    }

    /** Cancellation works for both queued and in-flight work; workers must honor the result. */
    @Synchronized
    fun cancel(key: String): Boolean {
        val queued = pending.indexOfFirst { it?.key == key }
        if (queued >= 0) {
            val request = pending[queued] ?: return false
            reservedBytes -= request.estimatedBytes
            removePendingAt(queued)
            return true
        }
        val running = active.indexOfFirst { it?.key == key }
        if (running >= 0) {
            val request = active[running] ?: return false
            reservedBytes -= request.estimatedBytes
            active[running] = null
            activeCount--
            return true
        }
        return false
    }

    /** Completion/failure releases the reservation exactly once. */
    @Synchronized
    fun complete(key: String, actualBytes: Long): Boolean {
        if (actualBytes < 0L || actualBytes > maxSingleAssetBytes) return false
        val slot = active.indexOfFirst { it?.key == key }
        if (slot < 0) return false
        val request = active[slot] ?: return false
        if (actualBytes > request.estimatedBytes) return false
        active[slot] = null
        activeCount--
        reservedBytes -= request.estimatedBytes
        return true
    }

    /** Cancels all queued and active work from an obsolete scene generation. */
    @Synchronized
    fun cancelSceneEpoch(sceneEpoch: Long): Int {
        if (sceneEpoch < 0L) return 0
        var cancelled = 0
        var i = 0
        while (i < pendingCount) {
            val request = pending[i]
            if (request != null && request.sceneEpoch == sceneEpoch) {
                reservedBytes -= request.estimatedBytes
                removePendingAt(i)
                cancelled++
            } else i++
        }
        for (slot in active.indices) {
            val request = active[slot]
            if (request != null && request.sceneEpoch == sceneEpoch) {
                reservedBytes -= request.estimatedBytes
                active[slot] = null
                activeCount--
                cancelled++
            }
        }
        return cancelled
    }

    @Synchronized
    fun clear() {
        pending.fill(null)
        active.fill(null)
        sequence.fill(0L)
        pendingCount = 0
        activeCount = 0
        reservedBytes = 0L
    }

    private fun containsKey(key: String): Boolean =
        pending.any { it?.key == key } || active.any { it?.key == key }

    private fun removePendingAt(index: Int) {
        for (i in index until pendingCount - 1) {
            pending[i] = pending[i + 1]
            sequence[i] = sequence[i + 1]
        }
        pendingCount--
        pending[pendingCount] = null
        sequence[pendingCount] = 0L
    }
}
