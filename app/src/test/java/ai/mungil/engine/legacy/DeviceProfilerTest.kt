package ai.mungil.engine.legacy

import ai.mungil.engine.*

import org.junit.Assert.assertEquals
import org.junit.Test
import android.os.PowerManager

class DeviceProfilerTest {
    @Test
    fun lowRamAndConstrainedHeapAlwaysSelectEcoTier() {
        assertEquals(
            DeviceTierId.ECO,
            DeviceProfiler.classifyHardwareTier(8_000, 512, 512, 8, true)
        )
        assertEquals(
            DeviceTierId.ECO,
            DeviceProfiler.classifyHardwareTier(4_000, 256, 384, 8, false)
        )
        assertEquals(
            DeviceTierId.ECO,
            DeviceProfiler.classifyHardwareTier(4_000, 512, 256, 8, false)
        )
    }

    @Test
    fun midRangeMemorySelectsMidTier() {
        assertEquals(
            DeviceTierId.MID,
            DeviceProfiler.classifyHardwareTier(6_000, 384, 384, 8, false)
        )
    }

    @Test
    fun cullingKeepsVisibleAndNearEdgePrimitives() {
        val viewport = ViewportBounds(0f, 100f, 0f, 100f)
        assertEquals(true, Culling.isRectInViewport(95f, 20f, 10f, 10f, viewport))
        assertEquals(true, Culling.isCircleInViewport(-4f, 50f, 6f, viewport, 0f))
        assertEquals(true, Culling.isPointInViewport(100f, 100f, viewport, 0f))
        assertEquals(true, Culling.isRectInViewport(98f, 40f, 8f, 8f, 0f, 100f, 0f, 100f, 0f))
        assertEquals(true, Culling.isCircleInViewport(0f, 50f, 2f, 0f, 100f, 0f, 100f, 0f))
    }

    @Test
    fun cullingRejectsPrimitivesOutsideBothAxes() {
        val viewport = ViewportBounds(0f, 100f, 0f, 100f)
        assertEquals(false, Culling.isRectInViewport(10f, 140f, 20f, 20f, viewport, 0f))
        assertEquals(false, Culling.isCircleInViewport(140f, 50f, 5f, viewport, 0f))
        assertEquals(false, Culling.isPointInViewport(50f, -40f, viewport, 0f))
        assertEquals(false, Culling.isRectInViewport(10f, 120f, 20f, 20f, 0f, 100f, 0f, 100f, 0f))
    }

    @Test
    fun ampleMemoryAndCpuSelectHdTier() {
        assertEquals(
            DeviceTierId.HD,
            DeviceProfiler.classifyHardwareTier(8_000, 768, 768, 8, false)
        )
    }
}
