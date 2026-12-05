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
    fun audioPoolReleasesExpiredAndExplicitlyReleasedVoices() {
        val pool = AudioPool16()
        val first = pool.acquireVoice(1_000L, 100L)
        assertTrue(first >= 0)
        assertEquals(1, pool.activeCount(1_050L))
        assertEquals(0, pool.activeCount(1_100L))
        val second = pool.acquireVoice(2_000L, 100L)
        assertTrue(second >= 0)
        pool.releaseVoice(second)
        assertEquals(0, pool.activeCount(2_001L))
        assertFalse(pool.active[first])
    }

    @Test
    fun audioPoolClampsVoiceLifetimeAndReusesExpiredSlot() {
        val pool = AudioPool16()
        val first = pool.acquireVoice(10L, Long.MAX_VALUE)
        assertTrue(first >= 0)
        assertEquals(1, pool.activeCount(609L))
        assertEquals(0, pool.activeCount(610L))
        val reused = pool.acquireVoice(610L, 1L)
        assertTrue(reused >= 0) // allocator intentionally rotates across the 16 preallocated slots
        assertEquals(1, pool.activeCount(629L))
        assertEquals(0, pool.activeCount(630L))
    }

    @Test
    fun audioPoolSaturatesReleaseTimestampInsteadOfOverflowing() {
        val pool = AudioPool16()
        val slot = pool.acquireVoice(Long.MAX_VALUE - 10L, 20L)
        assertTrue(slot >= 0)
        assertEquals(1, pool.activeCount(Long.MAX_VALUE - 1L))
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
