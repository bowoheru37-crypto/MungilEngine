package com.example.engine

import ai.mungil.engine.SoundEngine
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
    fun generatedTrackIsBoundedAndSanitized() {
        val spec = GeneratedTrackSpec(
            seed = 7, title = "  ", scale = "unknown", bpm = 999,
            leadNotes = List(100) { if (it == 0) Float.NaN else 9_000f },
            bassNotes = listOf(Float.POSITIVE_INFINITY, -10f),
            percHits = List(100) { 99 }
        )
        val normalized = SoundEngine.normalizeTrackSpec(spec)
        assertEquals(64, normalized.lead.size)
        assertEquals(2, normalized.bass.size)
        assertEquals(64, normalized.perc.size)
        assertEquals(240, normalized.bpm)
        assertEquals("Dawn Village Breeze", normalized.title)
        assertEquals(0f, normalized.lead.first(), 0f)
        assertEquals(8_000f, normalized.lead[1], 0f)
        assertEquals(0f, normalized.bass[0], 0f)
        assertEquals(2, normalized.perc[0])
        assertTrue(normalized.perc.all { it in 0..2 })
    }

    @Test
    fun emptyGeneratedTrackUsesSafeFallbackPatterns() {
        val normalized = SoundEngine.normalizeTrackSpec(
            GeneratedTrackSpec(
                seed = 1, title = "Custom", scale = "dorian", bpm = 0,
                leadNotes = emptyList(), bassNotes = emptyList(), percHits = emptyList()
            )
        )
        assertEquals(40, normalized.bpm)
        assertEquals(SoundEngine.getTrackConfig(1).lead, normalized.lead)
        assertEquals(SoundEngine.getTrackConfig(1).bass, normalized.bass)
        assertEquals(SoundEngine.getTrackConfig(1).perc, normalized.perc)
    }

    @Test
    fun customSfxRejectsNonFiniteAndOutOfRangeInputs() {
        val safe = SoundEngine.normalizeSfxSpec(
            GeneratedSfxSpec(
                seed = 1, name = "invalid", preset = "custom", wave = "unknown-wave",
                freqStart = Float.NaN, freqEnd = Float.POSITIVE_INFINITY,
                durationSec = Float.NaN, volume = 10f
            )
        )
        assertEquals("sine", safe.wave)
        assertEquals(440f, safe.freqStart, 0f)
        assertEquals(440f, safe.freqEnd, 0f)
        assertEquals(0.08f, safe.durationSec, 0f)
        assertEquals(0.35f, safe.volume, 0f)
    }

    @Test
    fun trackerPcmDurationFitsConfiguredStepInterval() {
        assertEquals(85L, SoundEngine.trackerPcmDurationMs(125L))
        assertEquals(160L, SoundEngine.trackerPcmDurationMs(254L))
        assertEquals(160L, SoundEngine.trackerPcmDurationMs(750L))
        assertEquals(40L, SoundEngine.trackerPcmDurationMs(1L))
    }

    @Test
    fun trackerDelayUsesRemainingMonotonicBudgetInsteadOfAddingFullStep() {
        assertEquals(125L, SoundEngine.trackerRemainingDelayMs(125L, 0L))
        assertEquals(45L, SoundEngine.trackerRemainingDelayMs(254L, 209L))
        assertEquals(0L, SoundEngine.trackerRemainingDelayMs(125L, 130L))
        assertEquals(0L, SoundEngine.trackerRemainingDelayMs(115L, Long.MAX_VALUE))
    }

    @Test
    fun audioVoiceLimiterCapsConcurrentVoicesAndRejectsUnderflow() {
        val limiter = BoundedVoiceLimiter(maximumVoices = 4)
        repeat(4) { assertTrue(limiter.tryAcquire()) }
        assertEquals(4, limiter.activeCount())
        assertFalse(limiter.tryAcquire())
        assertTrue(limiter.release())
        assertTrue(limiter.tryAcquire())
        assertEquals(4, limiter.activeCount())
        repeat(4) { assertTrue(limiter.release()) }
        assertFalse(limiter.release())
        assertEquals(0, limiter.activeCount())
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

    private fun assertInvalid(block: () -> Unit) {
        try {
            block()
            throw AssertionError("Expected IllegalArgumentException")
        } catch (_: IllegalArgumentException) {
            // Expected bounded-input rejection.
        }
    }
}
