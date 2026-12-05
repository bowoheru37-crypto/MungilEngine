package com.example.engine

import java.nio.ByteBuffer
import java.nio.ByteOrder

data class SnapshotPacketDecodeResult(val sequence: Long, val snapshotCount: Int)

/**
 * Versioned little-endian snapshot wire codec.
 *
 * Header: magic[4], protocolVersion[u16], snapshotCount[u16], sequence[u64].
 * Record: entityId[u64], tick[u64], position[3*f32], velocity[3*f32],
 * quaternion[x,y,z,w][4*f32]. The decoder validates the complete packet into
 * bounded staging before mutating the caller's destination array.
 */
object SnapshotPacketCodec {
    const val HEADER_BYTES = 16
    const val SNAPSHOT_BYTES = 56
    private const val MAGIC_0 = 0x4d
    private const val MAGIC_1 = 0x53
    private const val MAGIC_2 = 0x4e
    private const val MAGIC_3 = 0x50

    fun encodedSize(snapshotCount: Int): Int? {
        if (snapshotCount !in 1..SnapshotPacketGuard.MAX_SNAPSHOTS_PER_PACKET) return null
        val size = HEADER_BYTES.toLong() + snapshotCount.toLong() * SNAPSHOT_BYTES.toLong()
        return if (size <= SnapshotPacketGuard.MAX_PACKET_BYTES) size.toInt() else null
    }

    /** Encodes validated snapshots into caller-owned storage; returns bytes written or null. */
    fun encodeInto(
        snapshots: Array<EntityStateSnapshot?>,
        snapshotCount: Int,
        sequence: Long,
        destination: ByteArray
    ): Int? {
        val size = encodedSize(snapshotCount) ?: return null
        if (sequence < 0L || snapshotCount > snapshots.size || destination.size < size) return null
        for (i in 0 until snapshotCount) {
            val snapshot = snapshots[i] ?: return null
            if (!snapshot.isValid()) return null
            for (j in 0 until i) {
                val previous = snapshots[j] ?: return null
                if (previous.entityId == snapshot.entityId && previous.tick == snapshot.tick) return null
            }
        }

        val buffer = ByteBuffer.wrap(destination, 0, size).order(ByteOrder.LITTLE_ENDIAN)
        buffer.put(MAGIC_0.toByte())
        buffer.put(MAGIC_1.toByte())
        buffer.put(MAGIC_2.toByte())
        buffer.put(MAGIC_3.toByte())
        buffer.putShort(SnapshotPacketGuard.CURRENT_PROTOCOL_VERSION.toShort())
        buffer.putShort(snapshotCount.toShort())
        buffer.putLong(sequence)
        for (i in 0 until snapshotCount) {
            val s = snapshots[i]!!
            buffer.putLong(s.entityId)
            buffer.putLong(s.tick)
            buffer.putFloat(s.px); buffer.putFloat(s.py); buffer.putFloat(s.pz)
            buffer.putFloat(s.vx); buffer.putFloat(s.vy); buffer.putFloat(s.vz)
            buffer.putFloat(s.qx); buffer.putFloat(s.qy); buffer.putFloat(s.qz); buffer.putFloat(s.qw)
        }
        return size
    }

    /** Decodes into a caller-owned array only after every record and duplicate key validates. */
    fun decodeInto(packet: ByteArray, destination: Array<EntityStateSnapshot?>): SnapshotPacketDecodeResult? {
        if (packet.size !in HEADER_BYTES..SnapshotPacketGuard.MAX_PACKET_BYTES) return null
        val buffer = ByteBuffer.wrap(packet).order(ByteOrder.LITTLE_ENDIAN)
        if ((buffer.get().toInt() and 0xff) != MAGIC_0 ||
            (buffer.get().toInt() and 0xff) != MAGIC_1 ||
            (buffer.get().toInt() and 0xff) != MAGIC_2 ||
            (buffer.get().toInt() and 0xff) != MAGIC_3) return null
        val version = buffer.short.toInt() and 0xffff
        val count = buffer.short.toInt() and 0xffff
        val sequence = buffer.long
        if (!SnapshotPacketGuard.isValidEnvelope(version, packet.size, count, sequence) ||
            count > destination.size) return null
        val expectedSize = encodedSize(count) ?: return null
        if (packet.size != expectedSize) return null

        val staging = arrayOfNulls<EntityStateSnapshot>(count)
        repeat(count) { index ->
            val snapshot = EntityStateSnapshot(
                entityId = buffer.long,
                tick = buffer.long,
                px = buffer.float, py = buffer.float, pz = buffer.float,
                vx = buffer.float, vy = buffer.float, vz = buffer.float,
                qx = buffer.float, qy = buffer.float, qz = buffer.float, qw = buffer.float
            )
            if (!snapshot.isValid()) return null
            for (previousIndex in 0 until index) {
                val previous = staging[previousIndex] ?: return null
                if (previous.entityId == snapshot.entityId && previous.tick == snapshot.tick) return null
            }
            staging[index] = snapshot
        }
        for (i in 0 until count) destination[i] = staging[i]
        return SnapshotPacketDecodeResult(sequence, count)
    }
}
