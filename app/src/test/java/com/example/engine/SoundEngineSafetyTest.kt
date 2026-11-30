package com.example.engine

import org.junit.Assert.assertEquals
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
            seed = 7,
            title = "  ",
            scale = "unknown",
            bpm = 999,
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
                seed = 1,
                title = "Custom",
                scale = "dorian",
                bpm = 0,
                leadNotes = emptyList(),
                bassNotes = emptyList(),
                percHits = emptyList()
            )
        )

        assertEquals(40, normalized.bpm)
        assertEquals(SoundEngine.getTrackConfig(1).lead, normalized.lead)
        assertEquals(SoundEngine.getTrackConfig(1).bass, normalized.bass)
        assertEquals(SoundEngine.getTrackConfig(1).perc, normalized.perc)
    }

    @Test
    fun generatedSfxRejectsNonFiniteAndOutOfRangeParameters() {
        val normalized = SoundEngine.normalizeSfxSpec(
            GeneratedSfxSpec(
                seed = 1,
                name = "malformed",
                preset = "custom",
                wave = "unknown-wave",
                freqStart = Float.NaN,
                freqEnd = 99_000f,
                durationSec = Float.POSITIVE_INFINITY,
                volume = -5f
            )
        )

        assertEquals("sine", normalized.wave)
        assertEquals(440f, normalized.freqStart, 0f)
        assertEquals(8_000f, normalized.freqEnd, 0f)
        assertEquals(0.1f, normalized.durationSec, 0f)
        assertEquals(0.05f, normalized.volume, 0f)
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
