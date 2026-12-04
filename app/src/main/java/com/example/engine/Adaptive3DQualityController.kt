package com.example.engine

/**
 * Allocation-free-per-sample quality governor for a 3D render loop.
 *
 * Call once per completed frame. Do not call AI, perform I/O, or query Android
 * services from this class. Platform adapters sample thermal state elsewhere.
 */
enum class ThermalPressure(val severity: Int) {
    NONE(0),
    LIGHT(1),
    MODERATE(2),
    SEVERE(3),
    CRITICAL(4)
}

data class Adaptive3DQualitySnapshot(
    val resolutionScale: Float,
    val qualityLevel: Int,
    val averageFrameMs: Float,
    val targetFrameMs: Float,
    val thermalPressure: ThermalPressure,
    val changed: Boolean
)

class Adaptive3DQualityController(
    targetFps: Int = 30,
    initialQualityLevel: Int = 2,
    private val minQualityLevel: Int = 0,
    private val maxQualityLevel: Int = 4,
    private val degradeAfterSamples: Int = 8,
    private val upgradeAfterSamples: Int = 120,
    private val emaAlpha: Float = 0.12f,
    private val slowFrameRatio: Float = 1.08f,
    private val fastFrameRatio: Float = 0.78f
) {
    private val targetFrameMs: Float
    private var qualityLevel: Int
    private var averageFrameMs = 0f
    private var hasFrameSample = false
    private var slowSamples = 0
    private var fastSamples = 0
    private var thermalPressure = ThermalPressure.NONE
    private var changed = false

    init {
        require(targetFps in 15..120)
        require(minQualityLevel in 0..4)
        require(maxQualityLevel in minQualityLevel..4)
        require(initialQualityLevel in minQualityLevel..maxQualityLevel)
        require(degradeAfterSamples in 1..120)
        require(upgradeAfterSamples in 2..600)
        require(emaAlpha.isFinite() && emaAlpha in 0.01f..1f)
        require(slowFrameRatio.isFinite() && slowFrameRatio in 1.0f..2.0f)
        require(fastFrameRatio.isFinite() && fastFrameRatio in 0.1f..0.99f)
        targetFrameMs = 1000f / targetFps
        qualityLevel = initialQualityLevel
    }

    /**
     * Returns true only when the quality level changes.
     * Invalid frame-time samples are ignored without modifying controller state.
     */
    fun sample(frameMs: Float, pressure: ThermalPressure = thermalPressure): Boolean {
        changed = false
        if (!frameMs.isFinite() || frameMs <= 0f || frameMs > 1_000f) return false

        if (!hasFrameSample) {
            averageFrameMs = frameMs
            hasFrameSample = true
        } else {
            averageFrameMs += emaAlpha * (frameMs - averageFrameMs)
        }

        val previousPressure = thermalPressure
        thermalPressure = pressure

        if (pressure.severity > previousPressure.severity) {
            val drop = when (pressure) {
                ThermalPressure.LIGHT -> 0
                ThermalPressure.MODERATE -> 1
                ThermalPressure.SEVERE -> 2
                ThermalPressure.CRITICAL -> maxQualityLevel
                ThermalPressure.NONE -> 0
            }
            if (drop > 0) {
                changed = lowerQuality(drop)
                resetHysteresis()
                return changed
            }
        }

        if (pressure.severity >= ThermalPressure.SEVERE.severity) {
            resetHysteresis()
            return false
        }

        val slow = averageFrameMs > targetFrameMs * slowFrameRatio
        val fast = averageFrameMs < targetFrameMs * fastFrameRatio &&
            pressure.severity <= ThermalPressure.LIGHT.severity

        if (slow) {
            slowSamples = (slowSamples + 1).coerceAtMost(degradeAfterSamples)
            fastSamples = 0
            if (slowSamples >= degradeAfterSamples) {
                changed = lowerQuality(1)
                resetHysteresis()
            }
        } else if (fast) {
            fastSamples = (fastSamples + 1).coerceAtMost(upgradeAfterSamples)
            slowSamples = 0
            if (fastSamples >= upgradeAfterSamples) {
                changed = raiseQuality(1)
                resetHysteresis()
            }
        } else {
            resetHysteresis()
        }
        return changed
    }

    fun qualityLevel(): Int = qualityLevel

    fun resolutionScale(): Float = when (qualityLevel) {
        0 -> 0.60f
        1 -> 0.70f
        2 -> 0.80f
        3 -> 0.90f
        else -> 1.00f
    }

    /** Allocate a snapshot only when diagnostics/UI request one, never per frame. */
    fun snapshot(): Adaptive3DQualitySnapshot = Adaptive3DQualitySnapshot(
        resolutionScale = resolutionScale(),
        qualityLevel = qualityLevel,
        averageFrameMs = averageFrameMs,
        targetFrameMs = targetFrameMs,
        thermalPressure = thermalPressure,
        changed = changed
    )

    private fun lowerQuality(steps: Int): Boolean {
        val next = (qualityLevel - steps).coerceAtLeast(minQualityLevel)
        if (next == qualityLevel) return false
        qualityLevel = next
        return true
    }

    private fun raiseQuality(steps: Int): Boolean {
        val next = (qualityLevel + steps).coerceAtMost(maxQualityLevel)
        if (next == qualityLevel) return false
        qualityLevel = next
        return true
    }

    private fun resetHysteresis() {
        slowSamples = 0
        fastSamples = 0
    }
}
