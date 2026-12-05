package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GamePromptAnalyzerTest {
    private val analyzer = GamePromptAnalyzer()

    @Test
    fun extractsIndonesianMobilePlatformerWithoutChangingLegacySpecShape() {
        val result = analyzer.analyze(
            "Buat game platformer Android 2.5D pixel art. Pemain melompat, menghindari musuh, dan mengumpulkan koin. Tujuannya mencapai garis akhir."
        )
        assertEquals("platformer", result.spec.genre)
        assertEquals("mobile", result.spec.platform)
        assertEquals("2.5d", result.spec.perspective)
        assertEquals("pixel-art", result.spec.visualStyle)
        assertTrue("touch" in result.spec.controls)
        assertTrue("jump" in result.spec.mechanics)
        assertTrue("collect" in result.spec.mechanics)
        assertTrue(result.confidence.getValue("genre") > 0.8)
    }

    @Test
    fun recognizesMultiWordGenreAliasesAndAvoidsSubstringFalsePositives() {
        assertEquals("tower-defense", analyzer.analyze("Create a tower defense game").spec.genre)
        assertEquals("arcade", analyzer.analyze("Create a game about a puzzlebox character").spec.genre)
    }

    @Test
    fun recognizesPerspectiveAndVisualStyleIndependently() {
        val spec = analyzer.analyze("Create a third-person 3D low-poly adventure game").spec
        assertEquals("adventure", spec.genre)
        assertEquals("third-person", spec.perspective)
        assertEquals("low-poly", spec.visualStyle)
    }

    @Test
    fun recordsMissingDetailsInsteadOfInventingGameRules() {
        val result = analyzer.analyze("Buat game puzzle Android dengan pixel art")
        assertTrue("core objective" in result.missingDetails)
        assertTrue("win/lose or scoring rules" in result.missingDetails)
        assertFalse(result.spec.mechanics.contains("combat"))
    }

    @Test
    fun reportsContradictoryNetworkRequirements() {
        val result = analyzer.analyze("Create an online multiplayer game, offline only, no internet")
        assertTrue("NETWORK_REQUIREMENTS_CONFLICT" in result.warnings)
    }

    @Test
    fun rejectsOversizedPromptsBeforeProcessing() {
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            analyzer.analyze("x".repeat(LocalAiCore.MAX_PROMPT_CHARS + 1))
        }
    }

    @Test
    fun normalizesIndonesianDiacriticsAndCase() {
        assertEquals("puzzle", analyzer.analyze("BUAT TEKA-TEKI UNTUK ANDROID").spec.genre)
    }
}
