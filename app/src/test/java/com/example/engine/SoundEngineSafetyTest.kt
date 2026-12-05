package com.example.engine

import ai.mungil.engine.AudioPool16
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class SoundEngineSafetyTest {
    @Test
    fun pcmScratchBufferReusesBoundedStorageOnSameWorker() {
        val scratch = PcmScratchBuffer(maxSamples = 256)
        val first = scratch.acquire(64)
        val second = scratch.acquire(256)
        assertSame(first, second)
        assertEquals(256, first.size)
    }

    @Test
    fun pcmScratchBufferRejectsInvalidSampleCounts() {
        val scratch = PcmScratchBuffer(maxSamples = 128)
        assertInvalid { scratch.acquire(0) }
        assertInvalid { scratch.acquire(129) }
    }

    @Test
    fun audioPoolEnforcesSixteenConcurrentVoicesWithoutStealing() {
        val pool = AudioPool16()
        repeat(16) { assertTrue(pool.acquireVoice(1_000L, 300L) >= 0) }
        assertEquals(16, pool.activeCount(1_001L))
        assertEquals(-1, pool.acquireVoice(1_001L, 100L))
        assertEquals(16, pool.activeCount(1_001L))
    }

    @Test
    fun audioPoolDoesNotExpireOwnedVoicesAndSupportsExplicitRelease() {
        val pool = AudioPool16()
        val first = pool.acquireVoice(1_000L, 100L)
        assertTrue(first >= 0)
        assertEquals(1, pool.activeCount(1_050L))
        // Deadline is metadata only; an AudioTrack owner must release explicitly.
        assertEquals(1, pool.activeCount(1_100L))
        val second = pool.acquireVoice(2_000L, 100L)
        assertTrue(second >= 0)
        pool.releaseVoice(second)
        assertEquals(1, pool.activeCount(2_001L))
        pool.releaseVoice(first)
        assertEquals(0, pool.activeCount(2_001L))
        assertFalse(pool.active[first])
    }

    @Test
    fun audioPoolClampsDiagnosticLifetimeWithoutReclaimingOwnedSlot() {
        val pool = AudioPool16()
        val first = pool.acquireVoice(10L, Long.MAX_VALUE)
        assertTrue(first >= 0)
        assertEquals(610L, pool.releaseAtMs[first])
        assertEquals(1, pool.activeCount(609L))
        assertEquals(1, pool.activeCount(610L))
        val otherSlot = pool.acquireVoice(610L, 1L)
        assertTrue(otherSlot >= 0)
        assertTrue(otherSlot != first)
        pool.releaseVoice(otherSlot)
        assertEquals(1, pool.activeCount(610L))
        pool.releaseVoice(first)
        val reused = pool.acquireVoice(610L, 1L)
        assertTrue(reused >= 0)
        assertEquals(630L, pool.releaseAtMs[reused])
        pool.releaseVoice(reused)
        assertEquals(0, pool.activeCount(630L))
    }

    @Test
    fun audioPoolSaturatesDiagnosticTimestampWithoutExpiringVoice() {
        val pool = AudioPool16()
        val slot = pool.acquireVoice(Long.MAX_VALUE - 10L, 20L)
        assertTrue(slot >= 0)
        assertEquals(Long.MAX_VALUE, pool.releaseAtMs[slot])
        assertEquals(1, pool.activeCount(Long.MAX_VALUE - 1L))
        assertEquals(1, pool.activeCount(Long.MAX_VALUE))
        pool.releaseVoice(slot)
        assertEquals(0, pool.activeCount(Long.MAX_VALUE))
    }

    @Test
    fun audioPoolRejectsUnderflowAndIgnoresInvalidReleaseSlots() {
        val pool = AudioPool16()
        pool.releaseVoice(-1)
        pool.releaseVoice(16)
        assertEquals(0, pool.activeCount(0L))
    }

    private fun assertInvalid(block: () -> Unit) {
        try {
            block()
            throw AssertionError("Expected IllegalArgumentException")
        } catch (_: IllegalArgumentException) {
            // Expected bounded-input rejection.
        }
    }
}
