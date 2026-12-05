package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BinaryAssetContainerTest {
    @Test
    fun roundTripsHeaderAndPayloadForMeshAsset() {
        val payload = byteArrayOf(1, 2, 3, 4, 5)
        val encoded = BinaryAssetContainer.encode(
            BinaryAssetType.MESH,
            payload,
            BinaryAssetContainer.FLAG_STREAMABLE
        )
        assertNotNull(encoded)
        val bytes = encoded!!
        val inspection = BinaryAssetContainer.inspect(bytes)
        assertTrue(inspection.error.orEmpty(), inspection.valid)
        assertEquals(BinaryAssetType.MESH, inspection.header?.type)
        assertEquals(payload.size, inspection.header?.payloadLength)
        assertEquals(BinaryAssetContainer.FLAG_STREAMABLE, inspection.header?.flags)
        val decoded = ByteArray(payload.size)
        assertTrue(BinaryAssetContainer.copyPayload(bytes, decoded))
        assertTrue(payload.contentEquals(decoded))
    }

    @Test
    fun rejectsTruncatedAndIncorrectMagic() {
        assertFalse(BinaryAssetContainer.inspect(byteArrayOf(1, 2, 3)).valid)
        val bytes = BinaryAssetContainer.encode(BinaryAssetType.SCENE, byteArrayOf(9))!!
        bytes[0] = 0
        assertFalse(BinaryAssetContainer.inspect(bytes).valid)
    }

    @Test
    fun detectsPayloadCorruptionAndTrailingBytes() {
        val encoded = BinaryAssetContainer.encode(BinaryAssetType.TEXTURE, byteArrayOf(1, 2, 3))!!
        encoded[BinaryAssetContainer.HEADER_BYTES + 1] = 7
        assertTrue(BinaryAssetContainer.inspect(encoded).error.orEmpty().contains("checksum"))
        val clean = BinaryAssetContainer.encode(BinaryAssetType.TEXTURE, byteArrayOf(1, 2, 3))!!
        val trailing = clean + byteArrayOf(0)
        assertTrue(BinaryAssetContainer.inspect(trailing).error.orEmpty().contains("length"))
    }

    @Test
    fun rejectsUnknownVersionTypeAndFlags() {
        val version = BinaryAssetContainer.encode(BinaryAssetType.MATERIAL, byteArrayOf(1))!!
        version[4] = 2
        assertFalse(BinaryAssetContainer.inspect(version).valid)

        val type = BinaryAssetContainer.encode(BinaryAssetType.MATERIAL, byteArrayOf(1))!!
        type[6] = 99
        assertFalse(BinaryAssetContainer.inspect(type).valid)

        val flags = BinaryAssetContainer.encode(BinaryAssetType.MATERIAL, byteArrayOf(1))!!
        flags[8] = 4
        assertFalse(BinaryAssetContainer.inspect(flags).valid)
    }

    @Test
    fun enforcesPayloadLimitAndDestinationSize() {
        val bytes = BinaryAssetContainer.encode(BinaryAssetType.AUDIO, byteArrayOf(1, 2, 3))!!
        assertFalse(BinaryAssetContainer.inspect(bytes, maxPayloadBytes = 2).valid)
        assertFalse(BinaryAssetContainer.copyPayload(bytes, ByteArray(2)))
        assertTrue(BinaryAssetContainer.copyPayload(bytes, ByteArray(3)))
        assertNull(BinaryAssetContainer.encode(
            BinaryAssetType.AUDIO,
            byteArrayOf(1, 2, 3),
            maxPayloadBytes = 2
        ))
    }

    @Test
    fun rejectsUnknownFlagBitsDuringEncoding() {
        assertNull(BinaryAssetContainer.encode(BinaryAssetType.MESH, byteArrayOf(1), flags = 8))
    }
}
