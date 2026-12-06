package ai.mungil.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Cross-platform conformance mirror matching `portable-core/tests/conformance_v1.json`
 * and TypeScript `src/engine/canonicalContracts.ts` invariants.
 */
class CrossPlatformConformanceTest {
    @Test
    fun fixedStepLoopAndHardwareBudgetsMatchCanonicalContract() {
        // 30 Hz step nanos match C99 `mungil_fixed_loop_init(&loop, 30u, 3u)`
        val clock = FixedStepClock(fixedStepNanos = 1_000_000_000L / 30L, maxSubsteps = 3)
        assertEquals(33_333_333L, clock.fixedStepNanos)
        assertEquals(0, clock.advance(1_000_000_000L))
        assertEquals(3, clock.advance(1_200_000_000L))

        val eco = PortableRuntimePolicy.negotiate(
            PortableDeviceFacts(3072, 256, 4, true, true, false, false)
        )
        assertEquals(DeviceTierId.ECO, eco.tier)
        assertTrue(eco.maxEntities <= 256)
    }

    @Test
    fun math3dVectorsAndQuatMultiplyMatchC99AndTsConformance() {
        val v = Vec3f(3.0f, 4.0f, 0.0f).normalize()
        assertEquals(0.6f, v.x, 1e-6f)
        assertEquals(0.8f, v.y, 1e-6f)
        assertEquals(0.0f, v.z, 1e-6f)

        val qa = Quaternionf(0.0f, 0.70710677f, 0.0f, 0.70710677f)
        val qb = Quaternionf(0.0f, 0.70710677f, 0.0f, 0.70710677f)
        val qout = Quaternionf()
        Quaternionf.multiply(qa, qb, qout)
        assertEquals(1.0f, qout.y, 1e-5f)
        assertEquals(0.0f, qout.w, 1e-5f)
    }
}
