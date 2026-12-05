package ai.mungil.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.Assert.assertThrows

class QolbuCoreBoundsSafetyTest {
    @Test
    fun formatterDoesNotPartiallyWriteWhenOutputDoesNotFit() {
        val formatter = FastFormatter()
        formatter.buffer[63] = 'X'
        assertEquals(63, formatter.fastItoA(Int.MIN_VALUE, 63))
        assertEquals('X', formatter.buffer[63])
        assertEquals(0, formatter.fastItoA(1, -1))
    }

    @Test
    fun particlePoolRejectsExtremeFiniteInputsAndRetiresOverflow() {
        val pool = ParticlePool(2)
        pool.spawn(0f, 0f, Float.MAX_VALUE, 0f, 1f, 1f, 0)
        assertFalse(pool.active.any { it })

        pool.spawn(999_999f, 0f, 20_000f, 0f, 1f, 1f, 0)
        assertTrue(pool.active[0])
        pool.step(QolbuConstants.DT_MAX_SEC)
        assertFalse(pool.active[0])
    }

    @Test
    fun doubleBufferedTransformCapacityIsBounded() {
        assertThrows(IllegalArgumentException::class.java) { DoubleBufferedTransforms(0) }
        assertThrows(IllegalArgumentException::class.java) { DoubleBufferedTransforms(65_537) }
        assertTrue(DoubleBufferedTransforms(1).writeBack(0, 1f, 2f, 3f))
    }

    @Test
    fun cloakSpringResetsOnNonFiniteInput() {
        val spring = CloakSpringState(angle1 = Float.NaN, vel1 = 1f, angle2 = 2f, vel2 = 3f)
        QolbuCore.stepCloakSpring(spring, 0f, 0f, 1f / 30f)
        assertEquals(0f, spring.angle1, 0f)
        assertEquals(0f, spring.vel1, 0f)
        assertEquals(0f, spring.angle2, 0f)
        assertEquals(0f, spring.vel2, 0f)

        val extreme = CloakSpringState(angle1 = Float.MAX_VALUE, vel1 = 1f)
        QolbuCore.stepCloakSpring(extreme, 0f, 0f, 1f / 30f)
        assertEquals(0f, extreme.angle1, 0f)
        assertTrue(extreme.angle1.isFinite() && extreme.vel1.isFinite())
    }

    @Test
    fun formatterHandlesIntMinValueExactly() {
        val formatter = FastFormatter()
        val length = formatter.fastItoA(Int.MIN_VALUE, 0)
        assertEquals("-2147483648", String(formatter.buffer, 0, length))
    }

    @Test
    fun spatialGridRejectsInvalidAndUnboundedRanges() {
        assertThrows(IllegalArgumentException::class.java) { SpatialHashGrid(0f) }
        assertThrows(IllegalArgumentException::class.java) { SpatialHashGrid(Float.NaN) }

        val grid = SpatialHashGrid(32f)
        grid.insert(7, 0f, 0f, 16f, 16f)
        assertEquals(listOf(7), grid.query(0f, 0f, 16f, 16f))
        assertTrue(grid.query(Float.NaN, 0f, 1f, 1f).isEmpty())
        assertTrue(grid.query(0f, 0f, Float.MAX_VALUE, 1f).isEmpty())
        grid.insert(9, 0f, 0f, Float.MAX_VALUE, 1f)
        assertEquals(listOf(7), grid.query(0f, 0f, 16f, 16f))

        val tinyCellGrid = SpatialHashGrid(Float.MIN_VALUE)
        assertTrue(tinyCellGrid.query(Float.MAX_VALUE, 0f, 0f, 0f).isEmpty())
    }

    @Test
    fun spatialGridDeduplicatesIdsAcrossCells() {
        val grid = SpatialHashGrid(8f)
        grid.insert(42, 0f, 0f, 16f, 16f)
        assertEquals(listOf(42), grid.query(0f, 0f, 16f, 16f))
        // Dedupe state belongs to one query only; later queries must return the same entity.
        assertEquals(listOf(42), grid.query(0f, 0f, 16f, 16f))
    }

    @Test
    fun particlePoolBoundsCapacityAndRejectsInvalidParticles() {
        assertThrows(IllegalArgumentException::class.java) { ParticlePool(0) }
        assertThrows(IllegalArgumentException::class.java) { ParticlePool(4_097) }

        val pool = ParticlePool(4)
        pool.spawn(Float.NaN, 0f, 0f, 0f, 1f, 1f, 0)
        pool.spawn(0f, 0f, 0f, 0f, -1f, 1f, 0)
        assertFalse(pool.active.any { it })

        pool.spawn(1f, 2f, 3f, 4f, 1f, 2f, 0)
        assertTrue(pool.active[0])
        val beforeX = pool.x[0]
        assertEquals(1, pool.step(Float.NaN))
        assertEquals(beforeX, pool.x[0])
        pool.step(100f)
        assertTrue(pool.x[0] < beforeX + 1f)
    }

    @Test
    fun soaWorldRejectsInvalidCapacity() {
        assertThrows(IllegalArgumentException::class.java) { SoAWorld(0) }
        assertThrows(IllegalArgumentException::class.java) { SoAWorld(65_537) }
        assertEquals(0, SoAWorld(1).alloc())
    }

    @Test
    fun motionMatcherDoesNotPropagateNonFiniteInputs() {
        val matcher = MotionMatch120()
        assertEquals(0, matcher.findBestPoseIndex(Float.NaN))
        matcher.blendToSpeedPose(12f, Float.NaN)
        assertTrue(matcher.currentBoneAngles.all { it.isFinite() })
    }

    @Test
    fun movementBoundsPreventOverflowFromInvalidPreviousPosition() {
        val result = validateMoveBounds(Float.MAX_VALUE, Float.MAX_VALUE, 100f, 100f)
        assertTrue(result.first.isFinite())
        assertTrue(result.second.isFinite())
        assertTrue(result.first in QolbuConstants.WORLD_MIN_X..QolbuConstants.WORLD_MAX_X)
        assertTrue(result.second in QolbuConstants.WORLD_MIN_Y..QolbuConstants.WORLD_MAX_Y)
        assertFalse(validateMoveBounds(Float.NaN, 0f, 10f, 10f).third)
    }
}
