package com.example.engine

import org.junit.Assert.*
import org.junit.Test

class PortableRuntimeTest {
    @Test fun lowMemoryDevicesSelectBoundedSoftwareFallbackWhenNoGpuApiExists() {
        val policy = PortableRuntimePolicy.negotiate(
            PortableDeviceFacts(2048, 128, 4, true, false, false, false)
        )
        assertEquals(DeviceTierId.ECO, policy.tier)
        assertEquals(PortableBackend.SOFTWARE_INDEXED, policy.backend)
        assertEquals(256, policy.logicalWidth)
        assertTrue(policy.memoryBudgetBytes in 8L * 1024 * 1024..48L * 1024 * 1024)
        assertTrue(policy.maxEntities <= 128)
    }

    @Test fun backendNegotiationNeverAssumesVulkan() {
        val gles2 = PortableRuntimePolicy.negotiate(
            PortableDeviceFacts(8192, 512, 8, false, true, false, false)
        )
        assertEquals(PortableBackend.OPENGL_ES_2, gles2.backend)
    }

    @Test fun fixedStepClockBoundsCatchUpAfterLongPause() {
        val clock = FixedStepClock()
        assertEquals(0, clock.advance(1_000_000_000L))
        assertEquals(5, clock.advance(2_000_000_000L))
        assertTrue(clock.droppedNanos > 0L)
    }

    @Test fun fixedStepClockHandlesBackwardsTimestamp() {
        val clock = FixedStepClock()
        clock.advance(100L)
        assertEquals(0, clock.advance(50L))
    }

    @Test fun framebufferClipsWritesAndRects() {
        val fb = IndexedFrameBuffer(8, 8)
        assertFalse(fb.setPixel(-1, 0, 2))
        assertTrue(fb.setPixel(7, 7, 9))
        fb.fillRect(-2, -2, 4, 4, 3)
        val bytes = ByteArray(64)
        assertTrue(fb.copyTo(bytes))
        assertEquals(3, bytes[0].toInt() and 0xff)
        assertEquals(9, bytes[63].toInt() and 0xff)
        assertFalse(fb.copyTo(ByteArray(63)))
    }

    @Test fun framebufferRejectsOversizedAllocations() {
        assertThrows(IllegalArgumentException::class.java) {
            IndexedFrameBuffer(512, 480, 100)
        }
    }

    @Test fun adaptiveScalerRejectsInvalidSamplesAndStaysInBounds() {
        val scaler = AdaptiveResolutionController()
        assertEquals(1f, scaler.sample(Float.NaN, 60))
        repeat(100) { scaler.sample(100f, 60) }
        assertTrue(scaler.scale >= 0.60f)
        repeat(100) { scaler.sample(1f, 60) }
        assertTrue(scaler.scale <= 1f)
    }
}
