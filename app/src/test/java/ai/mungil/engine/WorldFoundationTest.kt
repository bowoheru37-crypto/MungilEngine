package ai.mungil.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.atomic.AtomicInteger

class WorldFoundationTest {
    @Test
    fun coordinatesMatchCanonicalZeroToOneThousandOffsetConvention() {
        val positive = WorldPosition.fromMeters(1_500.0, -1_500.0, 0.0)
        assertNotNull(positive)
        assertEquals(1L, positive!!.cellX)
        assertEquals(-2L, positive.cellY)
        assertEquals(500.0, positive.offsetX, 0.0)
        assertEquals(500.0, positive.offsetY, 0.0)
        assertTrue(positive.isValid())
    }

    @Test
    fun relativeConversionIncludesOriginOffsetAndIsBounded() {
        val point = WorldPosition.normalize(10L, 0L, -2L, 125.5, 0.0, 990.0)!!
        val origin = WorldPosition.normalize(10L, 0L, -2L, 25.5, 0.0, 10.0)!!
        val relative = point.relativeTo(origin)
        assertNotNull(relative)
        assertEquals(100.0, relative!!.x, 0.0)
        assertEquals(980.0, relative.z, 0.0)
        assertNull(point.relativeTo(WorldPosition.fromMeters(0.0, 0.0, 0.0)!!, 1_000.0))
    }

    @Test
    fun originRebasesWhenDistanceExceedsConfiguredRadius() {
        val origin = WorldPosition.fromMeters(0.0, 0.0, 0.0)!!
        val nearby = WorldPosition.fromMeters(100.0, 100.0, 0.0)!!
        val distant = WorldPosition.fromMeters(900.0, 0.0, 0.0)!!
        assertFalse(nearby.needsOriginRebase(origin, 500.0))
        assertTrue(distant.needsOriginRebase(origin, 500.0))
        val rebaser = WorldOriginRebaser(origin, 500.0)
        assertFalse(rebaser.update(nearby))
        assertEquals(origin, rebaser.origin)
        assertTrue(rebaser.update(distant))
        assertEquals(distant, rebaser.origin)
        assertEquals(0.0, rebaser.toLocal(distant)!!.x, 0.0)
    }

    @Test
    fun translationMatchesCanonicalBoundaryNormalization() {
        val point = WorldPosition.fromMeters(999.5, 0.125, 0.0)!!
        val moved = point.translate(1.0, 0.0, 0.0)
        assertNotNull(moved)
        assertEquals(1L, moved!!.cellX)
        assertEquals(0.5, moved.offsetX, 0.0)
        assertEquals(0.125, moved.offsetY, 0.0)
        assertNull(point.translate(Double.NaN, 0.0, 0.0))
    }

    @Test
    fun adjacentLargeSafeCellsRetainExactRelativeDistance() {
        val base = 9_007_199_254_740_000L
        val point = WorldPosition.normalize(base + 1L, 0L, 0L, 0.0, 0.0, 0.0)!!
        val origin = WorldPosition.normalize(base, 0L, 0L, 0.0, 0.0, 0.0)!!
        assertEquals(1_000.0, point.relativeTo(origin)!!.x, 0.0)
    }

    @Test
    fun veryLargeFiniteDistanceDoesNotOverflowTheCellDeltaBound() {
        val origin = WorldPosition.normalize(100L, 0L, 0L, 0.0, 0.0, 0.0)!!
        val adjacent = WorldPosition.normalize(101L, 0L, 0L, 0.0, 0.0, 0.0)!!
        assertEquals(1_000.0, adjacent.relativeTo(origin, Double.MAX_VALUE)!!.x, 0.0)
    }

    @Test
    fun relativeCoordinatesPreserveDoublePrecisionAndRejectUnsafeCellDeltas() {
        val origin = WorldPosition.fromMeters(0.0, 0.0, 0.0)!!
        val fractional = WorldPosition.fromMeters(0.125, 0.0, 0.0)!!
        assertEquals(0.125, fractional.relativeTo(origin)!!.x, 0.0)
        assertEquals(0.125f, fractional.relativeFloatTo(origin)!!.x, 0f)

        val low = WorldPosition.normalize(-WorldScale.MAX_SAFE_CELL, 0L, 0L, 0.0, 0.0, 0.0)!!
        val high = WorldPosition.normalize(WorldScale.MAX_SAFE_CELL, 0L, 0L, 0.0, 0.0, 0.0)!!
        assertNull(high.relativeTo(low, Double.MAX_VALUE))
    }

    @Test
    fun normalizationAllowsLargeOffsetWhenItCancelsTheInputCell() {
        val shift = WorldScale.MAX_SAFE_CELL.toDouble() * 2.0 - 2.0
        val normalized = WorldPosition.normalize(
            -WorldScale.MAX_SAFE_CELL, 0L, 0L,
            shift * WorldScale.CELL_SIZE_METERS, 0.0, 0.0
        )
        assertNotNull(normalized)
        assertEquals(WorldScale.MAX_SAFE_CELL - 2L, normalized!!.cellX)
        assertEquals(0.0, normalized.offsetX, 0.0)
    }

    @Test
    fun coordinatesOutsideCrossRuntimeSafeRangeAreRejected() {
        assertNull(WorldPosition.fromMeters(Double.NaN, 0.0, 0.0))
        assertNull(WorldPosition.normalize(WorldScale.MAX_SAFE_CELL, 0L, 0L, 1_000.0, 0.0, 0.0))
        assertNull(WorldPosition.normalize(WorldScale.MAX_SAFE_CELL + 1L, 0L, 0L, 0.0, 0.0, 0.0))
        assertNull(WorldPosition.fromMeters(Double.POSITIVE_INFINITY, 0.0, 0.0))
    }

    @Test
    fun seededRandomSequenceMatchesTheLockedXorshift64StarVector() {
        val random = WorldRandom(42L)
        assertEquals(6_255_019_084_209_693_600L, random.nextLong())
        assertEquals(-4_016_670_646_968_046_118L, random.nextLong())
        assertEquals(-3_871_288_216_479_333_770L, random.nextLong())
        assertEquals(-1_032_231_191_467_822_881L, random.nextLong())
    }

    @Test
    fun deterministicRandomStreamsCanBeSnapshottedAndRestored() {
        val first = WorldRandom(42L)
        val second = WorldRandom(42L)
        repeat(128) { assertEquals(first.nextLong(), second.nextLong()) }
        val snapshot = first.state
        val expected = first.nextLong()
        first.restoreState(snapshot)
        assertEquals(expected, first.nextLong())
        repeat(128) {
            val value = first.nextInt(7)
            assertTrue(value in 0 until 7)
        }
    }

    @Test(expected = IllegalArgumentException::class)
    fun randomRejectsNonPositiveBound() {
        WorldRandom(1L).nextInt(0)
    }

    @Test(expected = IllegalArgumentException::class)
    fun randomRejectsZeroRestoredState() {
        WorldRandom(1L).restoreState(0L)
    }

    @Test
    fun memoryBudgetSerializesConcurrentReservationsWithoutOversubscription() {
        val budget = WorldMemoryBudget(limitBytes = 1_000L)
        val successes = AtomicInteger()
        val workers = List(20) {
            Thread {
                if (budget.reserve(WorldMemoryClass.OTHER, 100L)) successes.incrementAndGet()
            }
        }
        workers.forEach { it.start() }
        workers.forEach { it.join() }
        assertEquals(10L, successes.get().toLong())
        assertEquals(1_000L, budget.usedBytes())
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
