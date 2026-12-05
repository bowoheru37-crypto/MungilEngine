package com.example.engine

/**
 * Backend-neutral GPU resource bookkeeping. All methods are control-plane operations:
 * call them outside the frame hot path. Platform handles never escape the backend adapter.
 */
enum class RenderResourceKind { MESH, MATERIAL, TEXTURE, SAMPLER, PROGRAM, RENDER_TARGET }
enum class RenderResourceState { FREE, QUEUED, READY, LOST, RELEASE_QUEUED, RELEASED, FAILED }

data class RenderResourceHandle(
    val kind: RenderResourceKind,
    val slot: Int,
    val generation: Int
) {
    init { require(slot >= 0 && generation > 0) }
}

data class RenderResourceDescriptor(
    val kind: RenderResourceKind,
    val byteSize: Long,
    val width: Int = 0,
    val height: Int = 0,
    val format: Int = 0,
    val sourceKey: String? = null
) {
    fun isValid(maxResourceBytes: Long, maxTextureDimension: Int): Boolean {
        if (byteSize <= 0L || byteSize > maxResourceBytes) return false
        if (width < 0 || height < 0) return false
        if (kind == RenderResourceKind.TEXTURE || kind == RenderResourceKind.RENDER_TARGET) {
            if (width !in 1..maxTextureDimension || height !in 1..maxTextureDimension) return false
        } else if (width != 0 || height != 0) return false
        return sourceKey == null || sourceKey.length <= 512
    }
}

/**
 * Fixed-capacity registry with generation-checked handles. It stores descriptors and
 * opaque backend IDs only; GLES/WebGL objects remain owned by their context adapter.
 */
class RenderResourceRegistry(
    private val capacity: Int = 256,
    private val maxResourceBytes: Long = 64L * 1024L * 1024L,
    private val maxTextureDimension: Int = 4096
) {
    // Validate capacity before allocating any arrays. A caller-supplied huge or
    // negative capacity must fail predictably instead of attempting an OOM allocation.
    private val validatedCapacity = capacity.also { require(it in 1..4096) }
    private val generations = IntArray(validatedCapacity) { 1 }
    private val states = Array(validatedCapacity) { RenderResourceState.FREE }
    private val kinds = arrayOfNulls<RenderResourceKind>(validatedCapacity)
    private val descriptors = arrayOfNulls<RenderResourceDescriptor>(validatedCapacity)
    private val backendIds = IntArray(validatedCapacity)
    private var contextGeneration = 1

    init {
        require(maxResourceBytes > 0L)
        require(maxTextureDimension in 1..16384)
    }

    @Synchronized
    fun allocate(descriptor: RenderResourceDescriptor): RenderResourceHandle? {
        if (!descriptor.isValid(maxResourceBytes, maxTextureDimension)) return null
        for (slot in states.indices) {
            if (states[slot] == RenderResourceState.FREE || states[slot] == RenderResourceState.RELEASED) {
                kinds[slot] = descriptor.kind
                descriptors[slot] = descriptor
                backendIds[slot] = 0
                states[slot] = RenderResourceState.QUEUED
                return RenderResourceHandle(descriptor.kind, slot, generations[slot])
            }
        }
        return null
    }

    @Synchronized
    fun markReady(handle: RenderResourceHandle, expectedContextGeneration: Int, backendId: Int): Boolean {
        val slot = validSlot(handle) ?: return false
        if (expectedContextGeneration != contextGeneration || backendId <= 0 ||
            states[slot] != RenderResourceState.QUEUED) return false
        backendIds[slot] = backendId
        states[slot] = RenderResourceState.READY
        return true
    }

    /**
     * Completes a failed upload only for the context generation that owned the attempt.
     * A stale failure callback must not poison a resource requeued after context recovery.
     */
    @Synchronized
    fun markFailed(handle: RenderResourceHandle, expectedContextGeneration: Int): Boolean {
        val slot = validSlot(handle) ?: return false
        if (expectedContextGeneration != contextGeneration ||
            states[slot] != RenderResourceState.QUEUED) return false
        backendIds[slot] = 0
        states[slot] = RenderResourceState.FAILED
        return true
    }

    @Synchronized
    fun queueRelease(handle: RenderResourceHandle): Boolean {
        val slot = validSlot(handle) ?: return false
        if (states[slot] == RenderResourceState.RELEASE_QUEUED ||
            states[slot] == RenderResourceState.RELEASED) return true
        if (states[slot] == RenderResourceState.FREE) return false
        if (states[slot] == RenderResourceState.LOST) {
            // The owning context is already destroyed, so no GPU delete callback can
            // arrive. Finalize immediately and invalidate the old generation handle.
            backendIds[slot] = 0
            descriptors[slot] = null
            kinds[slot] = null
            states[slot] = RenderResourceState.RELEASED
            generations[slot] = nextGeneration(generations[slot])
            return true
        }
        states[slot] = RenderResourceState.RELEASE_QUEUED
        return true
    }

    /** Called by the owning backend after the native object has actually been destroyed. */
    @Synchronized
    fun confirmReleased(handle: RenderResourceHandle): Boolean {
        val slot = validSlot(handle) ?: return false
        if (states[slot] != RenderResourceState.RELEASE_QUEUED &&
            states[slot] != RenderResourceState.FAILED) return false
        backendIds[slot] = 0
        descriptors[slot] = null
        kinds[slot] = null
        states[slot] = RenderResourceState.RELEASED
        generations[slot] = nextGeneration(generations[slot])
        return true
    }

    /** Invalidates context-owned IDs but retains descriptors for controlled restoration. */
    @Synchronized
    fun onContextLost(newContextGeneration: Int): Boolean {
        if (newContextGeneration <= contextGeneration) return false
        contextGeneration = newContextGeneration
        for (slot in states.indices) {
            when (states[slot]) {
                RenderResourceState.READY, RenderResourceState.QUEUED -> {
                    // Published IDs and pending uploads both belong to the old context.
                    backendIds[slot] = 0
                    states[slot] = RenderResourceState.LOST
                }
                RenderResourceState.RELEASE_QUEUED -> {
                    // Context destruction implicitly destroys its objects. Do not wait for
                    // a backend delete callback that can never safely run on the lost context.
                    backendIds[slot] = 0
                    descriptors[slot] = null
                    kinds[slot] = null
                    states[slot] = RenderResourceState.RELEASED
                    generations[slot] = nextGeneration(generations[slot])
                }
                else -> Unit
            }
        }
        return true
    }

    @Synchronized
    fun requeueLost(maxBytes: Long): Int {
        if (maxBytes <= 0L) return 0
        var used = 0L
        var count = 0
        for (slot in states.indices) {
            if (states[slot] != RenderResourceState.LOST) continue
            val descriptor = descriptors[slot] ?: continue
            if (descriptor.byteSize > maxBytes - used) continue
            used += descriptor.byteSize
            states[slot] = RenderResourceState.QUEUED
            count++
        }
        return count
    }

    @Synchronized
    fun state(handle: RenderResourceHandle): RenderResourceState? {
        val slot = validSlot(handle) ?: return null
        return states[slot]
    }

    @Synchronized
    fun backendId(handle: RenderResourceHandle): Int? {
        val slot = validSlot(handle) ?: return null
        return if (states[slot] == RenderResourceState.READY) backendIds[slot] else null
    }

    @Synchronized
    fun currentContextGeneration(): Int = contextGeneration

    private fun validSlot(handle: RenderResourceHandle): Int? {
        val slot = handle.slot
        if (slot !in states.indices || generations[slot] != handle.generation ||
            kinds[slot] != handle.kind) return null
        return slot
    }

    private fun nextGeneration(current: Int): Int =
        if (current == Int.MAX_VALUE) 1 else current + 1
}

enum class RenderPassKind { OPAQUE, TRANSPARENT, OVERLAY }

data class RenderPassDescriptor(
    val kind: RenderPassKind,
    val targetHandle: RenderResourceHandle? = null,
    val viewportX: Int = 0,
    val viewportY: Int = 0,
    val viewportWidth: Int,
    val viewportHeight: Int,
    val clearColor: Boolean = false,
    val clearDepth: Boolean = false,
    val depthTest: Boolean = true,
    val depthWrite: Boolean = true,
    val blending: Boolean = false
) {
    fun isValid(maxViewportDimension: Int): Boolean {
        if (maxViewportDimension <= 0 || viewportX < 0 || viewportY < 0 ||
            viewportWidth !in 1..maxViewportDimension ||
            viewportHeight !in 1..maxViewportDimension ||
            viewportX > maxViewportDimension - viewportWidth ||
            viewportY > maxViewportDimension - viewportHeight) return false
        if (kind == RenderPassKind.TRANSPARENT && depthWrite) return false
        if (kind == RenderPassKind.OVERLAY && depthTest) return false
        if (kind == RenderPassKind.TRANSPARENT && !blending) return false
        if (kind == RenderPassKind.OPAQUE && blending) return false
        return targetHandle == null || targetHandle.kind == RenderResourceKind.RENDER_TARGET
    }
}
