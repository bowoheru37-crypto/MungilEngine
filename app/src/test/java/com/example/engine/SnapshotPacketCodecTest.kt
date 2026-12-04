package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SnapshotPacketCodecTest {
    private fun snapshot(entity: Long, tick: Long, x: Float) = EntityStateSnapshot(
        entityId = entity, tick = tick,
        px = x, py = 2f, pz = 3f,
        vx = 0.5f, vy = 0f, vz = -0.5f,
        qx = 0f, qy = 0f, qz = 0f, qw = 1f
    )

    @Test
    fun roundTripsVersionedPacketIntoCallerOwnedArray() {
        val source = arrayOf<EntityStateSnapshot?>(snapshot(11L, 100L, 1.5f), snapshot(12L, 101L, -2f))
        val packet = ByteArray(SnapshotPacketCodec.encodedSize(2)!!)
        assertEquals(packet.size, SnapshotPacketCodec.encodeInto(source, 2, 77L, packet))
        val destination = arrayOfNulls<EntityStateSnapshot>(4)
        val decoded = SnapshotPacketCodec.decodeInto(packet, destination)!!
        assertEquals(77L, decoded.sequence)
        assertEquals(2, decoded.snapshotCount)
        assertEquals(source[0], destination[0])
        assertEquals(source[1], destination[1])
        assertNull(destination[2])
    }

    @Test
    fun rejectsBadMagicVersionLengthAndNegativeSequence() {
        val valid = ByteArray(SnapshotPacketCodec.encodedSize(1)!!)
        assertEquals(valid.size, SnapshotPacketCodec.encodeInto(arrayOf<EntityStateSnapshot?>(snapshot(1L, 1L, 0f)), 1, 1L, valid))
        val destination = arrayOfNulls<EntityStateSnapshot>(1)

        val badMagic = valid.copyOf().also { it[0] = 0 }
        assertNull(SnapshotPacketCodec.decodeInto(badMagic, destination))

        val badVersion = valid.copyOf().also { it[4] = 2 }
        assertNull(SnapshotPacketCodec.decodeInto(badVersion, destination))

        assertNull(SnapshotPacketCodec.decodeInto(valid.copyOf(valid.size - 1), destination))

        val negativeSequence = valid.copyOf().also { it[8] = 0xff.toByte(); it[9] = 0xff.toByte();
            it[10] = 0xff.toByte(); it[11] = 0xff.toByte(); it[12] = 0xff.toByte();
            it[13] = 0xff.toByte(); it[14] = 0xff.toByte(); it[15] = 0xff.toByte() }
        assertNull(SnapshotPacketCodec.decodeInto(negativeSequence, destination))
    }

    @Test
    fun rejectsInvalidSnapshotsDuplicateEntityTicksAndSmallDestinations() {
        val duplicate = arrayOf<EntityStateSnapshot?>(snapshot(3L, 4L, 1f), snapshot(3L, 4L, 2f))
        val duplicatePacket = ByteArray(SnapshotPacketCodec.encodedSize(2)!!)
        assertNull(SnapshotPacketCodec.encodeInto(duplicate, 2, 1L, duplicatePacket))

        val invalid = arrayOf<EntityStateSnapshot?>(snapshot(3L, 4L, Float.NaN))
        assertNull(SnapshotPacketCodec.encodeInto(invalid, 1, 1L, ByteArray(128)))

        val valid = arrayOf<EntityStateSnapshot?>(snapshot(3L, 4L, 1f))
        val packet = ByteArray(SnapshotPacketCodec.encodedSize(1)!!)
        assertTrue(SnapshotPacketCodec.encodeInto(valid, 1, 1L, packet) != null)
        assertNull(SnapshotPacketCodec.decodeInto(packet, emptyArray()))
        assertFalse(SnapshotPacketCodec.encodedSize(129) != null)
    }

    @Test
    fun invalidDecodeDoesNotMutateDestination() {
        val destination = arrayOf<EntityStateSnapshot?>(snapshot(90L, 9L, 9f))
        val invalid = ByteArray(SnapshotPacketCodec.encodedSize(1)!!)
        SnapshotPacketCodec.encodeInto(arrayOf<EntityStateSnapshot?>(snapshot(1L, 1L, 1f)), 1, 1L, invalid)
        invalid[32] = 0; invalid[33] = 0; invalid[34] = 0x80.toByte(); invalid[35] = 0x7f // +Infinity
        assertNull(SnapshotPacketCodec.decodeInto(invalid, destination))
        assertEquals(snapshot(90L, 9L, 9f), destination[0])
    }
}
