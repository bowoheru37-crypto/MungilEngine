package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class Adaptive3DQualityControllerTest {
    @Test
    fun sustainedSlowFramesLowerQualityAfterHysteresis() {
        val controller = Adaptive3DQualityController(
            targetFps = 30,
            initialQualityLevel = 3,
            degradeAfterSamples = 3
        )
        repeat(2) { assertFalse(controller.sample(50f)) }
        assertTrue(controller.sample(50f))
        assertEquals(2, controller.qualityLevel())
        assertEquals(0.80f, controller.resolutionScale())
    }

    @Test
    fun shortFrameSpikeDoesNotCauseQualityOscillation() {
        val controller = Adaptive3DQualityController(
            targetFps = 30,
            initialQualityLevel = 3,
            degradeAfterSamples = 4,
            emaAlpha = 0.5f
        )
        assertFalse(controller.sample(80f))
        repeat(3) { assertFalse(controller.sample(5f)) }
        assertEquals(3, controller.qualityLevel())
    }

    @Test
    fun criticalThermalPressureImmediatelyDropsToMinimum() {
        val controller = Adaptive3DQualityController(initialQualityLevel = 4)
        assertTrue(controller.sample(18f, ThermalPressure.CRITICAL))
        assertEquals(0, controller.qualityLevel())
        repeat(10) { assertFalse(controller.sample(18f, ThermalPressure.CRITICAL)) }
        assertEquals(0, controller.qualityLevel())
    }

    @Test
    fun severeThermalPressureReducesQualityOnlyOnPressureEscalation() {
        val controller = Adaptive3DQualityController(initialQualityLevel = 4)
        assertTrue(controller.sample(18f, ThermalPressure.SEVERE))
        assertEquals(2, controller.qualityLevel())
        repeat(20) { assertFalse(controller.sample(18f, ThermalPressure.SEVERE)) }
        assertEquals(2, controller.qualityLevel())
    }

    @Test
    fun qualityUpgradeRequiresLongSustainedHeadroom() {
        val controller = Adaptive3DQualityController(
            targetFps = 30,
            initialQualityLevel = 1,
            upgradeAfterSamples = 5
        )
        repeat(4) { assertFalse(controller.sample(10f)) }
        assertTrue(controller.sample(10f))
        assertEquals(2, controller.qualityLevel())
    }

    @Test
    fun moderateThermalPressureBlocksQualityUpgrade() {
        val controller = Adaptive3DQualityController(
            initialQualityLevel = 2,
            upgradeAfterSamples = 3
        )
        assertTrue(controller.sample(8f, ThermalPressure.MODERATE))
        repeat(10) { assertFalse(controller.sample(8f, ThermalPressure.MODERATE)) }
        assertEquals(1, controller.qualityLevel())
    }

    @Test
    fun invalidFrameSamplesAreIgnored() {
        val controller = Adaptive3DQualityController(initialQualityLevel = 2)
        assertFalse(controller.sample(Float.NaN))
        assertFalse(controller.sample(Float.POSITIVE_INFINITY))
        assertFalse(controller.sample(0f))
        assertFalse(controller.sample(-1f))
        assertFalse(controller.sample(1_001f))
        assertEquals(2, controller.qualityLevel())
        assertEquals(0f, controller.snapshot().averageFrameMs)
    }

    @Test
    fun clampsAtConfiguredQualityBounds() {
        val controller = Adaptive3DQualityController(
            initialQualityLevel = 0,
            minQualityLevel = 0,
            maxQualityLevel = 2,
            upgradeAfterSamples = 2
        )
        repeat(4) { controller.sample(5f) }
        assertEquals(2, controller.qualityLevel())
        repeat(20) { controller.sample(90f) }
        assertEquals(0, controller.qualityLevel())
    }
}
