package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SnapshotInterpolationBufferTest {
    private fun state(tick: Long, x: Float, velocity: Float = 1f) =
        EntityStateSnapshot(
            entityId = 7L, tick = tick,
            px = x, py = 0f, pz = 0f,
            vx = velocity, vy = 0f, vz = 0f
        )

    @Test
    fun insertsOutOfOrderAndInterpolatesBetweenSnapshots() {
        val buffer = SnapshotInterpolationBuffer(capacity = 4)
        assertTrue(buffer.insert(state(10, 10f)))
        assertTrue(buffer.insert(state(12, 14f)))
        assertTrue(buffer.insert(state(11, 12f)))

        val sampled = buffer.sample(10.5)!!
        assertEquals(10L, sampled.tick)
        assertEquals(11f, sampled.px, 0.0001f)
        assertEquals(3, buffer.size)
    }

    @Test
    fun rejectsDuplicatesInvalidAndCrossEntitySnapshots() {
        val buffer = SnapshotInterpolationBuffer()
        assertTrue(buffer.insert(state(1, 1f)))
        assertFalse(buffer.insert(state(1, 9f)))
        assertFalse(buffer.insert(state(2, Float.NaN)))
        assertFalse(buffer.insert(state(2, 2f).copy(entityId = 8L)))
        assertEquals(1, buffer.size)
    }

    @Test
    fun evictsOldestWithoutCorruptingSortedOrderWhenFull() {
        val buffer = SnapshotInterpolationBuffer(capacity = 3)
        assertTrue(buffer.insert(state(1, 1f)))
        assertTrue(buffer.insert(state(3, 3f)))
        assertTrue(buffer.insert(state(5, 5f)))
        assertTrue(buffer.insert(state(4, 4f)))
        assertEquals(3, buffer.size)
        assertNull(buffer.sample(2.0))
        assertEquals(3f, buffer.sample(3.0)!!.px, 0.0001f)
        assertEquals(4f, buffer.sample(4.0)!!.px, 0.0001f)
        assertEquals(5f, buffer.sample(5.0)!!.px, 0.0001f)
        assertFalse(buffer.insert(state(2, 2f)))
    }

    @Test
    fun extrapolationIsCappedAndDoesNotClaimUnsimulatedTicks() {
        val buffer = SnapshotInterpolationBuffer(capacity = 3, maxExtrapolationTicks = 2)
        assertTrue(buffer.insert(state(10, 10f, velocity = 2f)))
        val sampled = buffer.sample(20.0)!!
        assertEquals(12L, sampled.tick)
        assertEquals(14f, sampled.px, 0.0001f)
    }

    @Test
    fun quaternionInterpolationRemainsNormalized() {
        val buffer = SnapshotInterpolationBuffer()
        val a = state(0, 0f).copy(qw = 1f)
        val b = state(2, 2f).copy(qz = 1f, qw = 0f)
        assertTrue(buffer.insert(a))
        assertTrue(buffer.insert(b))
        val mid = buffer.sample(1.0)!!
        val length = mid.qx * mid.qx + mid.qy * mid.qy +
            mid.qz * mid.qz + mid.qw * mid.qw
        assertEquals(1f, length, 0.0001f)
    }

    @Test
    fun clearReleasesHistoryAndAllowsAnotherEntity() {
        val buffer = SnapshotInterpolationBuffer()
        assertTrue(buffer.insert(state(1, 1f)))
        buffer.clear()
        assertEquals(0, buffer.size)
        assertNull(buffer.sample(1.0))
        assertTrue(buffer.insert(state(1, 1f).copy(entityId = 99L)))
    }

    @Test
    fun packetEnvelopeRejectsUnsupportedOrOversizedInput() {
        assertTrue(SnapshotPacketGuard.isValidEnvelope(1, 128, 8, 0))
        assertFalse(SnapshotPacketGuard.isValidEnvelope(2, 128, 8, 0))
        assertFalse(SnapshotPacketGuard.isValidEnvelope(1, 65 * 1024, 8, 0))
        assertFalse(SnapshotPacketGuard.isValidEnvelope(1, 128, 129, 0))
        assertFalse(SnapshotPacketGuard.isValidEnvelope(1, 128, 8, -1))
    }
}
