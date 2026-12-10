package ai.mungil.engine

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor

/**
 * Android/JVM parity adapter for src/engine/worldScale.ts.
 * Canonical cells are 1 km and offsets are normalized to [0, 1_000).
 * Cell values are restricted to JavaScript's safe-integer range so serialized
 * world coordinates remain lossless across TypeScript and Kotlin runtimes.
 */
object WorldScale {
    const val CELL_SIZE_METERS: Double = 1_000.0
    const val DEFAULT_REBASE_DISTANCE_METERS: Double = 500.0
    const val MAX_SAFE_CELL: Long = 9_007_199_254_740_991L
}

data class WorldPosition(
    val cellX: Long,
    val cellY: Long,
    val cellZ: Long,
    val offsetX: Double,
    val offsetY: Double,
    val offsetZ: Double
) {
    fun isValid(): Boolean =
        cellX in -WorldScale.MAX_SAFE_CELL..WorldScale.MAX_SAFE_CELL &&
        cellY in -WorldScale.MAX_SAFE_CELL..WorldScale.MAX_SAFE_CELL &&
        cellZ in -WorldScale.MAX_SAFE_CELL..WorldScale.MAX_SAFE_CELL &&
        offsetX.isFinite() && offsetX >= 0.0 && offsetX < WorldScale.CELL_SIZE_METERS &&
        offsetY.isFinite() && offsetY >= 0.0 && offsetY < WorldScale.CELL_SIZE_METERS &&
        offsetZ.isFinite() && offsetZ >= 0.0 && offsetZ < WorldScale.CELL_SIZE_METERS

    /** Mirrors WorldOriginRebaser: rebase when Euclidean distance exceeds threshold. */
    fun needsOriginRebase(
        origin: WorldPosition,
        thresholdMeters: Double = WorldScale.DEFAULT_REBASE_DISTANCE_METERS
    ): Boolean {
        if (!thresholdMeters.isFinite() || thresholdMeters < 1.0 ||
            thresholdMeters >= WorldScale.CELL_SIZE_METERS * 100.0) return true
        val relative = relativeTo(origin, thresholdMeters * 2.0) ?: return true
        return relative.x * relative.x + relative.y * relative.y + relative.z * relative.z >
            thresholdMeters * thresholdMeters
    }

    /** Canonical translation adapter matching TypeScript and the C99/WASM ABI. */
    fun translate(dx: Double, dy: Double, dz: Double): WorldPosition? {
        if (!isValid() || !dx.isFinite() || !dy.isFinite() || !dz.isFinite()) return null
        return normalize(
            cellX, cellY, cellZ,
            offsetX + dx, offsetY + dy, offsetZ + dz
        )
    }

    /**
     * Canonical double-precision relative coordinates. Mirrors relativeWorldPosition:
     * unsafe cell deltas are rejected before arithmetic, even when Long can represent them.
     */
    fun relativeTo(origin: WorldPosition, maxDistanceMeters: Double = 1_000_000.0): RelativeWorldPosition? {
        if (!isValid() || !origin.isValid() || !maxDistanceMeters.isFinite() || maxDistanceMeters <= 0.0) return null
        // Keep this bound in Double: a valid finite maxDistance can exceed Long range.
        // Saturating Double.toLong() followed by +1 would overflow and diverge from TS/C.
        val maxCellDelta = ceil(maxDistanceMeters / WorldScale.CELL_SIZE_METERS) + 1.0
        val dxCells = cellX - origin.cellX
        val dyCells = cellY - origin.cellY
        val dzCells = cellZ - origin.cellZ
        if (abs(dxCells) > WorldScale.MAX_SAFE_CELL || abs(dyCells) > WorldScale.MAX_SAFE_CELL ||
            abs(dzCells) > WorldScale.MAX_SAFE_CELL ||
            abs(dxCells.toDouble()) > maxCellDelta ||
            abs(dyCells.toDouble()) > maxCellDelta ||
            abs(dzCells.toDouble()) > maxCellDelta) return null
        val x = dxCells.toDouble() * WorldScale.CELL_SIZE_METERS + offsetX - origin.offsetX
        val y = dyCells.toDouble() * WorldScale.CELL_SIZE_METERS + offsetY - origin.offsetY
        val z = dzCells.toDouble() * WorldScale.CELL_SIZE_METERS + offsetZ - origin.offsetZ
        if (!x.isFinite() || !y.isFinite() || !z.isFinite()) return null
        if (abs(x) > maxDistanceMeters || abs(y) > maxDistanceMeters || abs(z) > maxDistanceMeters) return null
        return RelativeWorldPosition(x, y, z)
    }

    /** Narrow the canonical double result only at the renderer boundary. */
    fun relativeFloatTo(origin: WorldPosition, maxDistanceMeters: Double = 1_000_000.0): FloatPosition? {
        val relative = relativeTo(origin, maxDistanceMeters) ?: return null
        if (abs(relative.x) > Float.MAX_VALUE.toDouble() ||
            abs(relative.y) > Float.MAX_VALUE.toDouble() ||
            abs(relative.z) > Float.MAX_VALUE.toDouble()) return null
        return FloatPosition(relative.x.toFloat(), relative.y.toFloat(), relative.z.toFloat())
    }

    companion object {
        fun fromMeters(x: Double, y: Double, z: Double): WorldPosition? {
            if (!x.isFinite() || !y.isFinite() || !z.isFinite()) return null
            return normalize(0L, 0L, 0L, x, y, z)
        }

        fun normalize(
            cellX: Long, cellY: Long, cellZ: Long,
            offsetX: Double, offsetY: Double, offsetZ: Double
        ): WorldPosition? {
            val axis = AxisResult()
            if (!normalizeAxis(cellX, offsetX, axis)) return null
            val normalizedCellX = axis.cell
            val normalizedOffsetX = axis.offset
            if (!normalizeAxis(cellY, offsetY, axis)) return null
            val normalizedCellY = axis.cell
            val normalizedOffsetY = axis.offset
            if (!normalizeAxis(cellZ, offsetZ, axis)) return null
            val normalizedCellZ = axis.cell
            val normalizedOffsetZ = axis.offset
            return WorldPosition(
                normalizedCellX, normalizedCellY, normalizedCellZ,
                normalizedOffsetX, normalizedOffsetY, normalizedOffsetZ
            )
        }

        private class AxisResult(var cell: Long = 0L, var offset: Double = 0.0)

        /** Reuses one scratch result so normalization allocates no per-axis tuples. */
        private fun normalizeAxis(cell: Long, offset: Double, result: AxisResult): Boolean {
            if (!offset.isFinite() || cell !in -WorldScale.MAX_SAFE_CELL..WorldScale.MAX_SAFE_CELL) return false
            val shiftDouble = floor(offset / WorldScale.CELL_SIZE_METERS)
            // Match TypeScript: the resulting cell must be safe; the intermediate
            // shift may be up to twice that range when it cancels the input cell.
            val maxShift = WorldScale.MAX_SAFE_CELL.toDouble() * 2.0
            if (!shiftDouble.isFinite() || shiftDouble < -maxShift || shiftDouble > maxShift) return false
            val shift = shiftDouble.toLong()
            if ((shift > 0L && cell > WorldScale.MAX_SAFE_CELL - shift) ||
                (shift < 0L && cell < -WorldScale.MAX_SAFE_CELL - shift)) return false
            var finalCell = cell + shift
            var local = offset - shift.toDouble() * WorldScale.CELL_SIZE_METERS
            // Match the TypeScript canonical normalizer's floating-point boundary correction.
            if (local >= WorldScale.CELL_SIZE_METERS) {
                local -= WorldScale.CELL_SIZE_METERS
                finalCell += 1L
            }
            if (local < 0.0) {
                local += WorldScale.CELL_SIZE_METERS
                finalCell -= 1L
            }
            if (finalCell !in -WorldScale.MAX_SAFE_CELL..WorldScale.MAX_SAFE_CELL ||
                !local.isFinite() || local < 0.0 || local >= WorldScale.CELL_SIZE_METERS) return false
            result.cell = finalCell
            result.offset = if (local == -0.0) 0.0 else local
            return true
        }
    }
}

data class RelativeWorldPosition(val x: Double, val y: Double, val z: Double)

data class FloatPosition(val x: Float, val y: Float, val z: Float) {
    fun isFinite(): Boolean = x.isFinite() && y.isFinite() && z.isFinite()
}

/** Stateful origin rebasing adapter with the same threshold policy as TypeScript. */
class WorldOriginRebaser(
    initialOrigin: WorldPosition = WorldPosition.fromMeters(0.0, 0.0, 0.0)!!,
    val thresholdMeters: Double = WorldScale.DEFAULT_REBASE_DISTANCE_METERS
) {
    var origin: WorldPosition = initialOrigin
        private set

    init {
        require(initialOrigin.isValid()) { "initial origin must be valid" }
        require(
            thresholdMeters.isFinite() &&
                thresholdMeters >= 1.0 &&
                thresholdMeters < WorldScale.CELL_SIZE_METERS * 100.0
        ) { "invalid origin rebase threshold" }
    }

    /** Returns true only when the active origin changes. */
    fun update(focus: WorldPosition): Boolean {
        if (!focus.isValid()) return false
        if (!focus.needsOriginRebase(origin, thresholdMeters)) return false
        origin = focus
        return true
    }

    fun toLocal(
        position: WorldPosition,
        maxDistanceMeters: Double = thresholdMeters * 4.0
    ): RelativeWorldPosition? = position.relativeTo(origin, maxDistanceMeters)
}

/** Deterministic xorshift64* generator with explicit snapshot/restore state. */
class WorldRandom(seed: Long) {
    var state: Long = normalizeSeed(seed)
        private set

    fun nextLong(): Long {
        var x = state
        x = x xor (x ushr 12)
        x = x xor (x shl 25)
        x = x xor (x ushr 27)
        state = x
        return x * MULTIPLIER
    }

    fun restoreState(snapshot: Long) {
        require(snapshot != 0L) { "xorshift state must be non-zero" }
        state = snapshot
    }

    /** Uniform bounded integer using rejection sampling; bound must be positive. */
    fun nextInt(bound: Int): Int {
        require(bound > 0) { "bound must be positive" }
        val limit = Long.MAX_VALUE - (Long.MAX_VALUE % bound.toLong())
        var value: Long
        do {
            value = nextLong().ushr(1)
        } while (value >= limit)
        return (value % bound.toLong()).toInt()
    }

    companion object {
        private const val NON_ZERO_SEED: Long = -7046029254386353131L
        private const val MULTIPLIER: Long = 2685821657736338717L
        private fun normalizeSeed(seed: Long): Long = if (seed == 0L) NON_ZERO_SEED else seed
    }
}

enum class WorldMemoryClass { TEXTURE, MESH, AUDIO, PHYSICS, AI, OTHER }

/**
 * Thread-safe reservation ledger. It accounts for engine-owned allocations;
 * it does not allocate or measure process/OS memory itself.
 */
class WorldMemoryBudget(
    val limitBytes: Long,
    classLimits: Map<WorldMemoryClass, Long> = emptyMap()
) {
    private val classLimits = classLimits.toMap()
    private val usedByClass = LongArray(WorldMemoryClass.values().size)

    init {
        require(limitBytes > 0L) { "limitBytes must be positive" }
        require(this.classLimits.values.all { it >= 0L }) { "class limits cannot be negative" }
        require(this.classLimits.values.all { it <= limitBytes }) { "class limits cannot exceed total budget" }
    }

    @Synchronized
    fun reserve(memoryClass: WorldMemoryClass, bytes: Long): Boolean {
        if (bytes <= 0L) return false
        val index = memoryClass.ordinal
        val current = usedByClass[index]
        val total = usedTotalUnsafe()
        if (Long.MAX_VALUE - current < bytes || Long.MAX_VALUE - total < bytes) return false
        val next = current + bytes
        val classLimit = classLimits[memoryClass]
        if (classLimit != null && next > classLimit) return false
        if (total + bytes > limitBytes) return false
        usedByClass[index] = next
        return true
    }

    @Synchronized
    fun release(memoryClass: WorldMemoryClass, bytes: Long): Boolean {
        if (bytes <= 0L) return false
        val index = memoryClass.ordinal
        if (bytes > usedByClass[index]) return false
        usedByClass[index] -= bytes
        return true
    }

    @Synchronized
    fun usedBytes(): Long = usedTotalUnsafe()

    @Synchronized
    fun usedBytes(memoryClass: WorldMemoryClass): Long = usedByClass[memoryClass.ordinal]

    private fun usedTotalUnsafe(): Long {
        var total = 0L
        for (value in usedByClass) total += value
        return total
    }
}
