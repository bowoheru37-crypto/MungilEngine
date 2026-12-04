package com.example.engine

/**
 * Fixed-capacity, allocation-free handoff for simulation-owned render state.
 *
 * The simulation/UI thread publishes a complete snapshot; the GL thread consumes
 * the latest complete snapshot into its own reusable storage. No mutable source
 * arrays are retained and readers never observe a partially copied frame.
 *
 * Positions and scales are XYZ triples; colors are linear RGBA quads.
 */
class Gles3FrameSnapshotBuffer(capacity: Int = DEFAULT_CAPACITY) {
    val capacity: Int = checkedCapacity(capacity)
    private val positions = FloatArray(this.capacity * 3)
    private val scales = FloatArray(this.capacity * 3)
    private val colors = FloatArray(this.capacity * 4)
    private val kinds = ByteArray(this.capacity)
    private var publishedFrameId = Long.MIN_VALUE
    private var consumedFrameId = Long.MIN_VALUE
    private var publishedCount = 0


    /**
     * Publishes a monotonically increasing frame. All inputs are validated before
     * shared state changes, so a rejected frame cannot corrupt the last good one.
     * Arrays may be larger than the active range; only the required prefix is read.
     */
    @Synchronized
    fun publish(
        frameId: Long,
        entityCount: Int,
        sourcePositions: FloatArray,
        sourceScales: FloatArray,
        sourceColors: FloatArray,
        sourceKinds: ByteArray
    ): Boolean {
        if (frameId <= publishedFrameId || entityCount !in 0..capacity) return false
        val positionCount = entityCount * 3
        val colorCount = entityCount * 4
        if (sourcePositions.size < positionCount ||
            sourceScales.size < positionCount ||
            sourceColors.size < colorCount ||
            sourceKinds.size < entityCount) return false

        for (i in 0 until positionCount) {
            if (!sourcePositions[i].isFinite()) return false
            val scale = sourceScales[i]
            if (!scale.isFinite() || scale <= 0f) return false
        }
        for (i in 0 until colorCount) {
            val color = sourceColors[i]
            if (!color.isFinite() || color !in 0f..1f) return false
        }
        for (i in 0 until entityCount) {
            if (sourceKinds[i] !in MIN_KIND..MAX_KIND) return false
        }

        sourcePositions.copyInto(positions, 0, 0, positionCount)
        sourceScales.copyInto(scales, 0, 0, positionCount)
        sourceColors.copyInto(colors, 0, 0, colorCount)
        sourceKinds.copyInto(kinds, 0, 0, entityCount)
        publishedCount = entityCount
        publishedFrameId = frameId
        return true
    }

    /**
     * Copies the newest published frame into caller-owned GL-thread storage.
     * Returns false when no newer frame exists or destination capacity is too small.
     */
    @Synchronized
    fun consumeInto(destination: Gles3FrameSnapshot): Boolean {
        if (publishedFrameId == Long.MIN_VALUE ||
            publishedFrameId <= consumedFrameId ||
            destination.capacity < publishedCount) return false

        val positionCount = publishedCount * 3
        val colorCount = publishedCount * 4
        positions.copyInto(destination.positions, 0, 0, positionCount)
        scales.copyInto(destination.scales, 0, 0, positionCount)
        colors.copyInto(destination.colors, 0, 0, colorCount)
        kinds.copyInto(destination.kinds, 0, 0, publishedCount)
        destination.entityCount = publishedCount
        destination.frameId = publishedFrameId
        consumedFrameId = publishedFrameId
        return true
    }

    @Synchronized
    fun latestFrameId(): Long = publishedFrameId

    companion object {
        const val DEFAULT_CAPACITY = 128
        const val MAX_CAPACITY = 1024
        const val KIND_RECT: Byte = 0
        const val KIND_ELLIPSE: Byte = 1
        const val KIND_MESH: Byte = 2
        const val MIN_KIND: Byte = KIND_RECT
        const val MAX_KIND: Byte = KIND_MESH

        private fun checkedCapacity(value: Int): Int {
            require(value in 1..MAX_CAPACITY)
            return value
        }
    }
}

/** Reusable destination owned exclusively by the consumer/render thread. */
class Gles3FrameSnapshot(capacity: Int = Gles3FrameSnapshotBuffer.DEFAULT_CAPACITY) {
    val capacity: Int = checkedCapacity(capacity)
    val positions = FloatArray(this.capacity * 3)
    val scales = FloatArray(this.capacity * 3)
    val colors = FloatArray(this.capacity * 4)
    val kinds = ByteArray(this.capacity)
    var entityCount: Int = 0
        internal set
    var frameId: Long = Long.MIN_VALUE
        internal set

    private fun checkedCapacity(value: Int): Int {
        require(value in 1..Gles3FrameSnapshotBuffer.MAX_CAPACITY)
        return value
    }
}
