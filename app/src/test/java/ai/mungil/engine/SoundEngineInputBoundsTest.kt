package ai.mungil.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SoundEngineInputBoundsTest {
    @Test
    fun generatedTrackFallsBackWhenCollectionsAreEmpty() {
        val normalized = SoundEngine.normalizeTrackSpec(
            GeneratedTrackSpec(
                seed = 1,
                title = "",
                scale = "unknown",
                bpm = Int.MIN_VALUE,
                leadNotes = emptyList(),
                bassNotes = emptyList(),
                percHits = emptyList()
            )
        )

        assertEquals(SoundEngine.LEVEL_TRACKS.getValue(1).lead, normalized.lead)
        assertEquals(SoundEngine.LEVEL_TRACKS.getValue(1).bass, normalized.bass)
        assertEquals(SoundEngine.LEVEL_TRACKS.getValue(1).perc, normalized.perc)
        assertEquals(40, normalized.bpm)
        assertEquals(SoundEngine.LEVEL_TRACKS.getValue(1).title, normalized.title)
    }

    @Test
    fun generatedTrackBoundsLengthAndNonFiniteFrequencies() {
        val normalized = SoundEngine.normalizeTrackSpec(
            GeneratedTrackSpec(
                seed = 2,
                title = "T".repeat(200),
                scale = "phrygian",
                bpm = 999,
                leadNotes = List(100) { if (it == 0) Float.NaN else 99_000f },
                bassNotes = listOf(Float.POSITIVE_INFINITY, -10f),
                percHits = List(100) { it - 50 }
            )
        )

        assertEquals(64, normalized.lead.size)
        assertEquals(64, normalized.perc.size)
        assertTrue(normalized.lead.all { it.isFinite() && it in 0f..8_000f })
        assertTrue(normalized.bass.all { it.isFinite() && it in 0f..4_000f })
        assertTrue(normalized.perc.all { it in 0..2 })
        assertEquals(80, normalized.title.length)
        assertEquals(240, normalized.bpm)
    }

    @Test
    fun generatedSfxRejectsInvalidFloatsAndUnknownWaveforms() {
        val normalized = SoundEngine.normalizeSfxSpec(
            GeneratedSfxSpec(
                seed = 3,
                name = "invalid",
                preset = "external",
                wave = "shell-command",
                freqStart = Float.NaN,
                freqEnd = Float.POSITIVE_INFINITY,
                durationSec = Float.NEGATIVE_INFINITY,
                volume = Float.NaN
            )
        )

        assertEquals("sine", normalized.wave)
        assertEquals(440f, normalized.freqStart)
        assertEquals(440f, normalized.freqEnd)
        assertEquals(0.08f, normalized.durationSec)
        assertEquals(0.15f, normalized.volume)
    }

    @Test
    fun generatedSfxClampsFiniteValuesToPlaybackLimits() {
        val normalized = SoundEngine.normalizeSfxSpec(
            GeneratedSfxSpec(
                seed = 4,
                name = "oversized",
                preset = "external",
                wave = "square",
                freqStart = 20_000f,
                freqEnd = -20f,
                durationSec = 9f,
                volume = 1f
            )
        )

        assertEquals(8_000f, normalized.freqStart)
        assertEquals(35f, normalized.freqEnd)
        assertEquals(0.5f, normalized.durationSec)
        assertEquals(0.35f, normalized.volume)
    }
}
