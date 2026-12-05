package com.example.engine

import org.junit.Assert.*
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder

class MeshAssetLoaderTest {
    private fun meshPayload(): ByteArray {
        val attributes = MeshBinarySchema.ATTRIBUTE_POSITION
        val vertices = 3
        val indices = 3
        val stride = 12
        val vertexBytes = vertices * stride
        val indexBytes = indices * 2
        val b = ByteBuffer.allocate(MeshBinarySchema.HEADER_BYTES + vertexBytes + indexBytes)
            .order(ByteOrder.LITTLE_ENDIAN)
        b.put(byteArrayOf(0x4d, 0x53, 0x48, 0x31))
        b.putShort(1); b.putShort(0)
        b.putInt(vertices); b.putInt(indices); b.putInt(attributes)
        b.put(0); b.put(2); b.putShort(stride.toShort())
        b.putInt(vertexBytes); b.putInt(indexBytes); b.putInt(0)
        repeat(3) { b.putFloat(-1f) }
        repeat(3) { b.putFloat(1f) }
        // Three positions.
        b.putFloat(0f); b.putFloat(0f); b.putFloat(0f)
        b.putFloat(1f); b.putFloat(0f); b.putFloat(0f)
        b.putFloat(0f); b.putFloat(1f); b.putFloat(0f)
        b.putShort(0); b.putShort(1); b.putShort(2)
        return b.array()
    }

    @Test fun loadsValidatedMeshIntoCallerOwnedStagingBuffers() {
        val encoded = BinaryAssetContainer.encode(BinaryAssetType.MESH, meshPayload())!!
        val vertices = ByteArray(36)
        val indices = ByteArray(6)
        val result = MeshAssetLoader.load(encoded, vertices, indices)
        assertTrue(result.error ?: "expected valid mesh", result.valid)
        assertEquals(36, result.vertexBytesWritten)
        assertEquals(6, result.indexBytesWritten)
        assertEquals(0.toByte(), vertices[0])
        assertEquals(0.toByte(), indices[0])
    }

    @Test fun rejectsWrongAssetTypeAndCompressedFlag() {
        val payload = meshPayload()
        val texture = BinaryAssetContainer.encode(BinaryAssetType.TEXTURE, payload)!!
        assertFalse(MeshAssetLoader.load(texture, ByteArray(128), ByteArray(64)).valid)
        val compressed = BinaryAssetContainer.encode(
            BinaryAssetType.MESH, payload, BinaryAssetContainer.FLAG_COMPRESSED
        )!!
        assertFalse(MeshAssetLoader.load(compressed, ByteArray(128), ByteArray(64)).valid)
    }

    @Test fun rejectsInsufficientStagingBuffersAndCorruptPayload() {
        val encoded = BinaryAssetContainer.encode(BinaryAssetType.MESH, meshPayload())!!
        assertFalse(MeshAssetLoader.load(encoded, ByteArray(1), ByteArray(1)).valid)
        val corrupt = encoded.clone().also { it[it.lastIndex] = (it.last().toInt() xor 1).toByte() }
        assertFalse(MeshAssetLoader.load(corrupt, ByteArray(128), ByteArray(64)).valid)
    }
}
