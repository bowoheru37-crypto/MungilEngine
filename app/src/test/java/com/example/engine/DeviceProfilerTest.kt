package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Test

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
    fun ampleMemoryAndCpuSelectHdTier() {
        assertEquals(
            DeviceTierId.HD,
            DeviceProfiler.classifyHardwareTier(8_000, 768, 768, 8, false)
        )
    }
}
