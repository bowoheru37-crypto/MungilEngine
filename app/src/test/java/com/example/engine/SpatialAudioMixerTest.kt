package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SpatialAudioMixerTest {
    private val listener = SpatialListener(
        position = SpatialVec3(0f, 0f, 0f),
        forward = SpatialVec3(0f, 0f, -1f),
        up = SpatialVec3(0f, 1f, 0f)
    )

    @Test
    fun centeredSourceUsesEqualPowerStereo() {
        val mix = SpatialAudioMixer.evaluate(listener, SpatialVec3(0f, 0f, -2f))!!
        assertEquals(0f, mix.pan, 0.0001f)
        assertEquals(mix.leftGain, mix.rightGain, 0.0001f)
        assertEquals(1f / 2f, mix.gain, 0.0001f)
    }

    @Test
    fun sourceOnRightPansRightAndSourceOnLeftPansLeft() {
        val right = SpatialAudioMixer.evaluate(listener, SpatialVec3(2f, 0f, 0f))!!
        val left = SpatialAudioMixer.evaluate(listener, SpatialVec3(-2f, 0f, 0f))!!
        assertTrue(right.pan > 0f)
        assertTrue(right.rightGain > right.leftGain)
        assertTrue(left.pan < 0f)
        assertTrue(left.leftGain > left.rightGain)
    }

    @Test
    fun maxDistanceMutesSourceAndDopplerIsBounded() {
        val far = SpatialAudioMixer.evaluate(
            listener, SpatialVec3(0f, 0f, -50f), maxDistance = 48f
        )!!
        assertEquals(0f, far.gain, 0f)
        val fast = SpatialAudioMixer.evaluate(
            listener,
            SpatialVec3(0f, 0f, -2f),
            sourceVelocity = SpatialVec3(0f, 0f, -2_000f)
        )!!
        assertTrue(fast.dopplerRatio in 0.5f..2f)
    }

    @Test
    fun approachingAndRecedingSourceHaveExpectedPitchDirection() {
        val approaching = SpatialAudioMixer.evaluate(
            listener, SpatialVec3(0f, 0f, -5f),
            sourceVelocity = SpatialVec3(0f, 0f, 1f)
        )!!
        val receding = SpatialAudioMixer.evaluate(
            listener, SpatialVec3(0f, 0f, -5f),
            sourceVelocity = SpatialVec3(0f, 0f, -1f)
        )!!
        assertTrue(approaching.dopplerRatio > 1f)
        assertTrue(receding.dopplerRatio < 1f)
    }

    @Test
    fun rejectsInvalidListenerBasisAndParameters() {
        assertNull(SpatialAudioMixer.evaluate(
            listener.copy(forward = SpatialVec3(0f, 0f, 0f)),
            SpatialVec3(1f, 0f, 0f)
        ))
        assertNull(SpatialAudioMixer.evaluate(
            listener, SpatialVec3(Float.NaN, 0f, 0f)
        ))
        assertNull(SpatialAudioMixer.evaluate(
            listener, SpatialVec3(1f, 0f, 0f), referenceDistance = 0f
        ))
    }

    @Test
    fun pansMonoPcmIntoCallerOwnedStereoBuffer() {
        val mono = shortArrayOf(1000, -1000, 32767)
        val stereo = ShortArray(6)
        assertTrue(SpatialAudioMixer.panPcmInto(mono, stereo, 0.5f, 1f))
        assertEquals(500, stereo[0].toInt())
        assertEquals(1000, stereo[1].toInt())
        assertEquals(-500, stereo[2].toInt())
        assertEquals(-1000, stereo[3].toInt())
        assertFalse(SpatialAudioMixer.panPcmInto(mono, ShortArray(2), 1f, 1f))
        assertFalse(SpatialAudioMixer.panPcmInto(mono, ShortArray(6), Float.NaN, 1f))
    }
}
