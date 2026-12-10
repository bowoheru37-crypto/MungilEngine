package ai.mungil.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WorldFoundationTest {
    @Test
    fun coordinatesNormalizeAcrossPositiveAndNegativeCellBoundaries() {
        val positive = WorldPosition.fromMeters(1_500.0, -1_500.0, 0.0)
        assertNotNull(positive)
        assertEquals(2L, positive!!.cellX)
        assertEquals(-1L, positive.cellY)
        assertEquals(-500.0, positive.offsetX, 0.0)
        assertEquals(-500.0, positive.offsetY, 0.0)
        assertTrue(positive.isValid())
    }

    @Test
    fun originRelativeConversionIsBoundedAndFinite() {
        val position = WorldPosition.normalize(10L, 0L, -2L, 125.5, 0.0, -10.0)!!
        val relative = position.relativeTo(WorldOrigin(10L, 0L, -2L))
        assertNotNull(relative)
        assertEquals(125.5f, relative!!.x, 0f)
        assertNull(position.relativeTo(WorldOrigin(0L, 0L, 0L), 1_000.0))
    }

    @Test
    fun originRebasesWhenCameraMovesBeyondConfiguredRadius() {
        val origin = WorldOrigin(0L, 0L, 0L)
        val nearby = WorldPosition.fromMeters(100.0, 100.0, 0.0)!!
        val distant = WorldPosition.fromMeters(9_000.0, 0.0, 0.0)!!
        assertFalse(nearby.needsOriginRebase(origin, 8_192.0))
        assertTrue(distant.needsOriginRebase(origin, 8_192.0))
        assertEquals(WorldOrigin.near(distant), WorldOrigin(distant.cellX, distant.cellY, distant.cellZ))
    }

    @Test
    fun adjacentLargeWorldCellsRetainExactRelativeDistance() {
        val base = 9_007_199_254_740_993L
        val position = WorldPosition.normalize(base + 1L, 0L, 0L, 0.0, 0.0, 0.0)!!
        val relative = position.relativeTo(WorldOrigin(base, 0L, 0L))
        assertNotNull(relative)
        assertEquals(1_000f, relative!!.x, 0f)
    }

    @Test
    fun invalidAndOverflowingCoordinatesAreRejected() {
        assertNull(WorldPosition.fromMeters(Double.NaN, 0.0, 0.0))
        assertNull(WorldPosition.normalize(Long.MAX_VALUE, 0L, 0L, 500.0, 0.0, 0.0))
        assertNull(WorldPosition.fromMeters(Double.POSITIVE_INFINITY, 0.0, 0.0))
    }

    @Test
    fun deterministicRandomStreamsMatchAndRespectBounds() {
        val first = WorldRandom(42L)
        val second = WorldRandom(42L)
        repeat(128) {
            assertEquals(first.nextLong(), second.nextLong())
        }
        repeat(128) {
            val value = first.nextInt(7)
            assertTrue(value in 0 until 7)
        }
    }

    @Test(expected = IllegalArgumentException::class)
    fun randomRejectsNonPositiveBound() {
        WorldRandom(1L).nextInt(0)
    }

    @Test
    fun memoryBudgetEnforcesTotalAndPerClassLimitsAndSafeRelease() {
        val budget = WorldMemoryBudget(
            limitBytes = 1_024L,
            classLimits = mapOf(WorldMemoryClass.TEXTURE to 512L, WorldMemoryClass.AUDIO to 256L)
        )
        assertTrue(budget.reserve(WorldMemoryClass.TEXTURE, 512L))
        assertFalse(budget.reserve(WorldMemoryClass.TEXTURE, 1L))
        assertTrue(budget.reserve(WorldMemoryClass.AUDIO, 256L))
        assertTrue(budget.reserve(WorldMemoryClass.MESH, 256L))
        assertFalse(budget.reserve(WorldMemoryClass.OTHER, 1L))
        assertFalse(budget.release(WorldMemoryClass.MESH, 257L))
        assertTrue(budget.release(WorldMemoryClass.MESH, 256L))
        assertEquals(768L, budget.usedBytes())
    }
}
