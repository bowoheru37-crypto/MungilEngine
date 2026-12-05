package com.example.engine

import org.junit.Assert.*
import org.junit.Test

class Gles3HardwareLimitsTest {
    @Test fun acceptsReportedHardwareLimitsWithoutInflatingThem() {
        val limits = Gles3HardwareLimits.from(2048, 16, 32)
        assertNotNull(limits)
        assertEquals(2048, limits!!.maxTextureSize)
        assertEquals(16, limits.maxVertexAttributes)
        assertEquals(32, limits.maxCombinedTextureUnits)
    }

    @Test fun rejectsZeroAndBelowContractLimits() {
        assertNull(Gles3HardwareLimits.from(0, 16, 32))
        assertNull(Gles3HardwareLimits.from(2048, 0, 32))
        assertNull(Gles3HardwareLimits.from(2048, 16, 0))
        assertNull(Gles3HardwareLimits.from(63, 16, 32))
        assertNull(Gles3HardwareLimits.from(2048, 7, 32))
    }
}
