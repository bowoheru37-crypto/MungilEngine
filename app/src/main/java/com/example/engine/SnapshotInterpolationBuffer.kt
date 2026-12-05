package com.example.engine

/**
 * Validated, bounded state snapshot used at the network/presentation boundary.
 * The transport decoder must enforce packet byte limits before constructing this value.
 */
data class EntityStateSnapshot(
    val entityId: Long,
    val tick: Long,
    val px: Float,
    val py: Float,
    val pz: Float,
    val vx: Float,
    val vy: Float,
    val vz: Float,
    val qx: Float = 0f,
    val qy: Float = 0f,
    val qz: Float = 0f,
    val qw: Float = 1f
) {
    fun isValid(): Boolean {
        if (entityId <= 0L || tick < 0L) return false
        if (!px.isFinite() || !py.isFinite() || !pz.isFinite() ||
            !vx.isFinite() || !vy.isFinite() || !vz.isFinite() ||
            !qx.isFinite() || !qy.isFinite() || !qz.isFinite() || !qw.isFinite()) return false
        val qLengthSquared = qx * qx + qy * qy + qz * qz + qw * qw
        return qLengthSquared.isFinite() && qLengthSquared in 0.25f..2.25f
    }
}

/**
 * Fixed-capacity interpolation history for one entity.
 *
 * Insertions are bounded O(capacity); sampling is O(capacity) and allocates only
 * the returned immutable snapshot. No transport, disk, or blocking work is done here.
 */
class SnapshotInterpolationBuffer(
    val capacity: Int = 8,
    private val maxExtrapolationTicks: Long = 2L
) {
    private val entries: Array<EntityStateSnapshot?> 
    private var count = 0
    private var entityId = 0L

    init {
        require(capacity in 2..32)
        require(maxExtrapolationTicks in 0L..8L)
        entries = arrayOfNulls(capacity)
    }

    val size: Int get() = count

    /** Rejects invalid, duplicate, cross-entity, or too-old snapshots. */
    fun insert(snapshot: EntityStateSnapshot): Boolean {
        if (!snapshot.isValid()) return false
        if (count > 0 && snapshot.entityId != entityId) return false
        if (count == 0) entityId = snapshot.entityId

        var insertion = count
        for (i in 0 until count) {
            val existing = entries[i] ?: return false
            if (existing.tick == snapshot.tick) return false
            if (existing.tick > snapshot.tick) {
                insertion = i
                break
            }
        }
        if (count == capacity && insertion == 0) return false

        if (count < capacity) {
            for (i in count downTo insertion + 1) entries[i] = entries[i - 1]
            count++
        } else {
            // Evict the oldest sample, then shift within the fixed array.
            for (i in 0 until capacity - 1) entries[i] = entries[i + 1]
            insertion = (insertion - 1).coerceAtLeast(0)
            for (i in capacity - 1 downTo insertion + 1) entries[i] = entries[i - 1]
        }
        entries[insertion] = snapshot
        return true
    }

    /**
     * Samples at a presentation tick. Interpolates position/velocity and uses
     * normalized quaternion lerp with shortest-arc sign correction.
     * Beyond the newest sample, extrapolation is capped by maxExtrapolationTicks.
     */
    fun sample(targetTick: Double): EntityStateSnapshot? {
        if (count == 0 || !targetTick.isFinite() || targetTick < 0.0) return null
        val first = entries[0] ?: return null
        val last = entries[count - 1] ?: return null
        if (targetTick < first.tick.toDouble()) return null

        for (i in 1 until count) {
            val right = entries[i] ?: continue
            if (targetTick <= right.tick.toDouble()) {
                val left = entries[i - 1] ?: return null
                val span = right.tick - left.tick
                if (span <= 0L) return null
                val t = ((targetTick - left.tick.toDouble()) / span.toDouble()).toFloat()
                    .coerceIn(0f, 1f)
                val result = interpolate(left, right, t, targetTick.toLong())
                return if (result.isValid()) result else null
            }
        }

        val extra = (targetTick - last.tick.toDouble()).coerceAtLeast(0.0)
            .coerceAtMost(maxExtrapolationTicks.toDouble()).toFloat()
        val extraTicks = extra.toLong()
        val outputTick = if (extraTicks > Long.MAX_VALUE - last.tick) {
            Long.MAX_VALUE
        } else {
            last.tick + extraTicks
        }
        val result = last.copy(
            tick = outputTick,
            px = last.px + last.vx * extra,
            py = last.py + last.vy * extra,
            pz = last.pz + last.vz * extra
        )
        return if (result.isValid()) result else null
    }

    fun clear() {
        entries.fill(null)
        count = 0
        entityId = 0L
    }

    private fun interpolate(
        a: EntityStateSnapshot,
        b: EntityStateSnapshot,
        t: Float,
        outputTick: Long
    ): EntityStateSnapshot {
        var bx = b.qx
        var by = b.qy
        var bz = b.qz
        var bw = b.qw
        val dot = a.qx * bx + a.qy * by + a.qz * bz + a.qw * bw
        if (dot < 0f) {
            bx = -bx; by = -by; bz = -bz; bw = -bw
        }
        var qx = a.qx + (bx - a.qx) * t
        var qy = a.qy + (by - a.qy) * t
        var qz = a.qz + (bz - a.qz) * t
        var qw = a.qw + (bw - a.qw) * t
        val inverseLength = 1f / kotlin.math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw)
        qx *= inverseLength; qy *= inverseLength; qz *= inverseLength; qw *= inverseLength
        return EntityStateSnapshot(
            entityId = a.entityId,
            tick = outputTick,
            px = lerp(a.px, b.px, t),
            py = lerp(a.py, b.py, t),
            pz = lerp(a.pz, b.pz, t),
            vx = lerp(a.vx, b.vx, t),
            vy = lerp(a.vy, b.vy, t),
            vz = lerp(a.vz, b.vz, t),
            qx = qx, qy = qy, qz = qz, qw = qw
        )
    }

    private fun lerp(a: Float, b: Float, t: Float): Float = a + (b - a) * t
}

/** Cheap pre-allocation checks for a decoded snapshot packet envelope. */
object SnapshotPacketGuard {
    const val MAX_PACKET_BYTES = 64 * 1024
    const val MAX_SNAPSHOTS_PER_PACKET = 128
    const val CURRENT_PROTOCOL_VERSION = 1

    fun isValidEnvelope(
        protocolVersion: Int,
        encodedBytes: Int,
        snapshotCount: Int,
        sequence: Long
    ): Boolean =
        protocolVersion == CURRENT_PROTOCOL_VERSION &&
            encodedBytes in 1..MAX_PACKET_BYTES &&
            snapshotCount in 0..MAX_SNAPSHOTS_PER_PACKET &&
            sequence >= 0L
}
