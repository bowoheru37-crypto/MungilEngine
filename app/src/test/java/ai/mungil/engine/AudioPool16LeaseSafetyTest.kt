package ai.mungil.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AudioPool16LeaseSafetyTest {
    @Test
    fun elapsedDeadlineDoesNotRecycleAnOwnedVoice() {
        val pool = AudioPool16()
        val leases = LongArray(AudioPool16.VOICE_COUNT) { index ->
            pool.acquireVoiceLease(nowMs = 100L, durationMs = 20L, kind = index)
        }

        assertTrue(leases.all { it != 0L })
        assertEquals(AudioPool16.VOICE_COUNT, pool.activeCount(10_000L))
        assertEquals(0L, pool.acquireVoiceLease(nowMs = 10_000L, durationMs = 20L))
    }

    @Test
    fun staleCompletionCannotReleaseReusedSlot() {
        val pool = AudioPool16()
        val oldLease = pool.acquireVoiceLease(nowMs = 100L, durationMs = 20L)
        assertNotEquals(0L, oldLease)
        val blockers = LongArray(AudioPool16.VOICE_COUNT - 1) {
            pool.acquireVoiceLease(nowMs = 100L, durationMs = 100L)
        }
        assertTrue(blockers.all { it != 0L })

        assertTrue(pool.releaseVoiceLease(oldLease))
        val newLease = pool.acquireVoiceLease(nowMs = 10_000L, durationMs = 20L)
        assertNotEquals(0L, newLease)
        assertEquals(oldLease.toInt(), newLease.toInt())

        assertFalse(pool.releaseVoiceLease(oldLease))
        assertEquals(AudioPool16.VOICE_COUNT, pool.activeCount(10_000L))
        assertTrue(pool.releaseVoiceLease(newLease))
        blockers.forEach { assertTrue(pool.releaseVoiceLease(it)) }
        assertEquals(0, pool.activeCount(10_000L))
    }

    @Test
    fun clearInvalidatesOldLeaseGeneration() {
        val pool = AudioPool16()
        val oldLease = pool.acquireVoiceLease(nowMs = 1L, durationMs = 100L)
        pool.clear()
        val blockers = LongArray(AudioPool16.VOICE_COUNT - 1) {
            pool.acquireVoiceLease(nowMs = 2L, durationMs = 100L)
        }
        val newLease = pool.acquireVoiceLease(nowMs = 2L, durationMs = 100L)

        assertNotEquals(0L, newLease)
        assertEquals(oldLease.toInt(), newLease.toInt())
        assertFalse(pool.releaseVoiceLease(oldLease))
        assertEquals(AudioPool16.VOICE_COUNT, pool.activeCount(2L))
        assertTrue(pool.releaseVoiceLease(newLease))
        blockers.forEach { assertTrue(pool.releaseVoiceLease(it)) }
        assertEquals(0, pool.activeCount(2L))
    }

    @Test
    fun legacySlotApiStillHonorsHardVoiceLimit() {
        val pool = AudioPool16()
        repeat(AudioPool16.VOICE_COUNT) { index ->
            assertTrue(pool.acquireVoice(0L, 100L, index) >= 0)
        }
        assertEquals(-1, pool.acquireVoice(0L, 100L))
        pool.releaseVoice(0)
        assertTrue(pool.acquireVoice(1L, 100L) >= 0)
    }
}
