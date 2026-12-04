package com.example.engine

import org.junit.Assert.*
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder

class MeshBinarySchemaTest {
    private fun fixture(index: Int = 1, encoding: Int = 0): ByteArray {
        val attributes = MeshBinarySchema.ATTRIBUTE_POSITION or MeshBinarySchema.ATTRIBUTE_NORMAL or MeshBinarySchema.ATTRIBUTE_UV0
        val scalar = if (encoding == 0) 4 else 2
        val stride = 8 * scalar
        val vertices = 3
        val indices = 3
        val vertexBytes = vertices * stride
        val indexBytes = indices * 2
        val buffer = ByteBuffer.allocate(MeshBinarySchema.HEADER_BYTES + vertexBytes + indexBytes).order(ByteOrder.LITTLE_ENDIAN)
        buffer.put(byteArrayOf(0x4d, 0x53, 0x48, 0x31))
        buffer.putShort(1); buffer.putShort(0)
        buffer.putInt(vertices); buffer.putInt(indices); buffer.putInt(attributes)
        buffer.put(encoding.toByte()); buffer.put(2.toByte())
        buffer.putShort(stride.toShort()); buffer.putInt(vertexBytes); buffer.putInt(indexBytes); buffer.putInt(0)
        repeat(3) { buffer.putFloat(-1f) }
        repeat(3) { buffer.putFloat(1f) }
        if (encoding == 0) repeat(vertexBytes / 4) { buffer.putFloat(0f) }
        else repeat(vertexBytes / 2) { buffer.putShort(0) }
        buffer.putShort(0); buffer.putShort(1); buffer.putShort(index.toShort())
        return buffer.array()
    }

    @Test fun acceptsValidFloatMeshAndReportsLayout() {
        val result = MeshBinarySchema.inspect(fixture())
        assertTrue(result.error ?: "expected valid mesh", result.valid)
        assertEquals(3, result.header?.vertexCount)
        assertEquals(32, result.header?.layout?.strideBytes)
        assertTrue(result.header?.layout?.hasNormal == true)
        assertTrue(result.header?.layout?.hasUv0 == true)
    }

    @Test fun rejectsOutOfRangeIndex() {
        val result = MeshBinarySchema.inspect(fixture(index = 3))
        assertFalse(result.valid)
        assertTrue(result.error!!.contains("Index"))
    }

    @Test fun acceptsQuantizedMesh() {
        assertTrue(MeshBinarySchema.inspect(fixture(encoding = 1)).valid)
    }

    @Test fun rejectsUnknownAttributeAndEncoding() {
        val unknownAttribute = fixture().also { it[16] = 0x10 }
        assertFalse(MeshBinarySchema.inspect(unknownAttribute).valid)
        val unknownEncoding = fixture().also { it[20] = 9 }
        assertFalse(MeshBinarySchema.inspect(unknownEncoding).valid)
    }

    @Test fun rejectsStrideAndBufferLengthMismatch() {
        val badStride = fixture().also { it[22] = 1 }
        assertFalse(MeshBinarySchema.inspect(badStride).valid)
        val badLength = fixture().also { it[24] = 0 }
        assertFalse(MeshBinarySchema.inspect(badLength).valid)
    }

    @Test fun rejectsNonFiniteFloatVertexAndBadBounds() {
        val badFloat = fixture().also { ByteBuffer.wrap(it).order(ByteOrder.LITTLE_ENDIAN).putFloat(60, Float.NaN) }
        assertFalse(MeshBinarySchema.inspect(badFloat).valid)
        val badBounds = fixture().also { ByteBuffer.wrap(it).order(ByteOrder.LITTLE_ENDIAN).putFloat(36, 2f) }
        assertFalse(MeshBinarySchema.inspect(badBounds).valid)
    }

    @Test fun rejectsTruncatedAndOversizedPayload() {
        assertFalse(MeshBinarySchema.inspect(byteArrayOf(1, 2, 3)).valid)
        assertFalse(MeshBinarySchema.inspect(ByteArray(MeshBinarySchema.MAX_PAYLOAD_BYTES + 1)).valid)
    }
}
