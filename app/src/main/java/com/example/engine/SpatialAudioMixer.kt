package com.example.engine

import kotlin.math.abs
import kotlin.math.sqrt

data class SpatialVec3(val x: Float, val y: Float, val z: Float) {
    fun isFinite(): Boolean = x.isFinite() && y.isFinite() && z.isFinite()
}

data class SpatialListener(
    val position: SpatialVec3,
    val forward: SpatialVec3,
    val up: SpatialVec3
)

data class SpatialMix(
    val gain: Float,
    val pan: Float,
    val leftGain: Float,
    val rightGain: Float,
    val dopplerRatio: Float
)

/**
 * Allocation-light spatial mix calculations and caller-buffer PCM panning.
 *
 * Coordinates use a right-handed listener basis. Distance attenuation is
 * inverse-distance with a non-zero reference distance and hard max-distance
 * cutoff. Pan uses equal-power gains. Doppler is bounded to avoid extreme
 * pitch shifts from malformed/high-velocity game state.
 */
object SpatialAudioMixer {
    private const val EPSILON = 1e-5f
    private const val SPEED_OF_SOUND = 343f

    fun evaluate(
        listener: SpatialListener,
        sourcePosition: SpatialVec3,
        sourceVelocity: SpatialVec3 = SpatialVec3(0f, 0f, 0f),
        listenerVelocity: SpatialVec3 = SpatialVec3(0f, 0f, 0f),
        referenceDistance: Float = 1f,
        maxDistance: Float = 48f,
        rolloff: Float = 1f
    ): SpatialMix? {
        if (!listener.position.isFinite() || !listener.forward.isFinite() ||
            !listener.up.isFinite() || !sourcePosition.isFinite() ||
            !sourceVelocity.isFinite() || !listenerVelocity.isFinite() ||
            !referenceDistance.isFinite() || !maxDistance.isFinite() ||
            !rolloff.isFinite() || referenceDistance <= 0f ||
            maxDistance < referenceDistance || rolloff !in 0f..4f) return null

        val fx = listener.forward.x
        val fy = listener.forward.y
        val fz = listener.forward.z
        val forwardLength = sqrt(fx * fx + fy * fy + fz * fz)
        if (!forwardLength.isFinite() || forwardLength <= EPSILON) return null
        val nx = fx / forwardLength
        val ny = fy / forwardLength
        val nz = fz / forwardLength

        // right = forward x up; reject degenerate listener orientation.
        var rx = ny * listener.up.z - nz * listener.up.y
        var ry = nz * listener.up.x - nx * listener.up.z
        var rz = nx * listener.up.y - ny * listener.up.x
        val rightLength = sqrt(rx * rx + ry * ry + rz * rz)
        if (!rightLength.isFinite() || rightLength <= EPSILON) return null
        rx /= rightLength
        ry /= rightLength
        rz /= rightLength

        val dx = sourcePosition.x - listener.position.x
        val dy = sourcePosition.y - listener.position.y
        val dz = sourcePosition.z - listener.position.z
        val distanceSquared = dx * dx + dy * dy + dz * dz
        if (!distanceSquared.isFinite()) return null
        val distance = sqrt(distanceSquared)
        if (distance >= maxDistance) return SpatialMix(0f, 0f, 0f, 0f, 1f)

        val safeDistance = distance.coerceAtLeast(referenceDistance)
        val gain = (referenceDistance / (referenceDistance + rolloff *
            (safeDistance - referenceDistance))).coerceIn(0f, 1f)
        val inverseDistance = if (distance > EPSILON) 1f / distance else 0f
        val pan = ((dx * rx + dy * ry + dz * rz) * inverseDistance).coerceIn(-1f, 1f)
        val left = sqrt((1f - pan) * 0.5f) * gain
        val right = sqrt((1f + pan) * 0.5f) * gain

        val radialSource = (sourceVelocity.x * dx + sourceVelocity.y * dy +
            sourceVelocity.z * dz) * inverseDistance
        val radialListener = (listenerVelocity.x * dx + listenerVelocity.y * dy +
            listenerVelocity.z * dz) * inverseDistance
        val numerator = SPEED_OF_SOUND - radialListener
        val denominator = SPEED_OF_SOUND - radialSource
        val doppler = if (abs(denominator) <= EPSILON) 1f
            else (numerator / denominator).coerceIn(0.5f, 2f)
        return SpatialMix(gain, pan, left, right, doppler)
    }

    /** Converts mono PCM to interleaved stereo in a caller-owned output array. */
    fun panPcmInto(
        mono: ShortArray,
        outputStereo: ShortArray,
        leftGain: Float,
        rightGain: Float
    ): Boolean {
        if (!leftGain.isFinite() || !rightGain.isFinite() ||
            leftGain !in 0f..1f || rightGain !in 0f..1f ||
            outputStereo.size.toLong() < mono.size.toLong() * 2L) return false
        for (i in mono.indices) {
            val sample = mono[i].toInt()
            outputStereo[i * 2] = (sample * leftGain).toInt()
                .coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
            outputStereo[i * 2 + 1] = (sample * rightGain).toInt()
                .coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
        }
        return true
    }
}
