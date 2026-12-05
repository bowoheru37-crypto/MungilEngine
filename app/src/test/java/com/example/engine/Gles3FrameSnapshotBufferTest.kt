package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class Gles3FrameSnapshotBufferTest {
    @Test
    fun publishesAndConsumesCompleteSnapshotWithoutRetainingSourceArrays() {
        val buffer = Gles3FrameSnapshotBuffer(capacity = 2)
        val positions = floatArrayOf(1f, 2f, 3f, 4f, 5f, 6f)
        val scales = floatArrayOf(1f, 1f, 1f, 2f, 2f, 2f)
        val colors = floatArrayOf(1f, 0f, 0f, 1f, 0f, 1f, 0f, 1f)
        val kinds = byteArrayOf(
            Gles3FrameSnapshotBuffer.KIND_RECT,
            Gles3FrameSnapshotBuffer.KIND_ELLIPSE
        )

        assertTrue(buffer.publish(1L, 2, positions, scales, colors, kinds))
        positions.fill(99f)
        scales.fill(99f)
        colors.fill(0f)
        kinds.fill(Gles3FrameSnapshotBuffer.KIND_MESH)

        val destination = Gles3FrameSnapshot(capacity = 2)
        assertTrue(buffer.consumeInto(destination))
        assertEquals(1L, destination.frameId)
        assertEquals(2, destination.entityCount)
        assertEquals(1f, destination.positions[0])
        assertEquals(6f, destination.positions[5])
        assertEquals(1f, destination.colors[0])
        assertEquals(0f, destination.colors[1])
        assertEquals(Gles3FrameSnapshotBuffer.KIND_RECT, destination.kinds[0])
        assertEquals(Gles3FrameSnapshotBuffer.KIND_ELLIPSE, destination.kinds[1])
        assertFalse(buffer.consumeInto(destination))
    }

    @Test
    fun rejectsInvalidFramesWithoutReplacingLastGoodSnapshot() {
        val buffer = Gles3FrameSnapshotBuffer(capacity = 1)
        val destination = Gles3FrameSnapshot(capacity = 1)
        val positions = floatArrayOf(1f, 2f, 3f)
        val scales = floatArrayOf(1f, 1f, 1f)
        val colors = floatArrayOf(1f, 1f, 1f, 1f)
        val kinds = byteArrayOf(Gles3FrameSnapshotBuffer.KIND_RECT)

        assertTrue(buffer.publish(7L, 1, positions, scales, colors, kinds))
        assertFalse(buffer.publish(8L, 1, floatArrayOf(Float.NaN, 0f, 0f), scales, colors, kinds))
        assertFalse(buffer.publish(8L, 1, positions, floatArrayOf(1f, 0f, 1f), colors, kinds))
        assertFalse(buffer.publish(8L, 1, positions, scales, floatArrayOf(1f, 2f, 3f, 4f), kinds))
        assertFalse(buffer.publish(8L, 1, positions, scales, colors, byteArrayOf(9)))
        assertFalse(buffer.publish(7L, 1, positions, scales, colors, kinds))
        assertFalse(buffer.publish(8L, 2, positions, scales, colors, kinds))

        assertTrue(buffer.consumeInto(destination))
        assertEquals(7L, destination.frameId)
        assertEquals(1f, destination.positions[0])
    }

    @Test
    fun rejectsInsufficientDestinationAndAcceptsNextMonotonicFrame() {
        val buffer = Gles3FrameSnapshotBuffer(capacity = 2)
        val positions = floatArrayOf(0f, 0f, 0f, 1f, 1f, 1f)
        val scales = floatArrayOf(1f, 1f, 1f, 1f, 1f, 1f)
        val colors = FloatArray(8) { 1f }
        val kinds = byteArrayOf(0, 1)

        assertTrue(buffer.publish(1L, 2, positions, scales, colors, kinds))
        assertFalse(buffer.consumeInto(Gles3FrameSnapshot(capacity = 1)))

        val destination = Gles3FrameSnapshot(capacity = 2)
        assertTrue(buffer.consumeInto(destination))
        assertTrue(buffer.publish(2L, 0, FloatArray(0), FloatArray(0), FloatArray(0), ByteArray(0)))
        assertTrue(buffer.consumeInto(destination))
        assertEquals(2L, destination.frameId)
        assertEquals(0, destination.entityCount)
    }
}
