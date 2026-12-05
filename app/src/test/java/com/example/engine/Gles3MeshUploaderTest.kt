package com.example.engine

import org.junit.Assert.*
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder

class Gles3MeshUploaderTest {
    private fun header(indexType: MeshIndexType = MeshIndexType.UINT16) = MeshBinaryHeader(
        version = MeshBinarySchema.VERSION,
        vertexCount = 3,
        indexCount = 3,
        layout = MeshVertexLayout(MeshBinarySchema.ATTRIBUTE_POSITION or MeshBinarySchema.ATTRIBUTE_NORMAL,
            MeshVertexEncoding.FLOAT32, 24),
        indexType = indexType,
        vertexBytes = 72,
        indexBytes = 3 * indexType.bytes,
        positionMin = floatArrayOf(-1f, -1f, -1f),
        positionMax = floatArrayOf(1f, 1f, 1f)
    )

    private fun vertices(): ByteArray {
        val b = ByteBuffer.allocate(72).order(ByteOrder.LITTLE_ENDIAN)
        val values = floatArrayOf(
            -1f, 0f, 0f, 0f, 1f, 0f,
             1f, 0f, 0f, 0f, 1f, 0f,
             0f, 1f, 0f, 0f, 1f, 0f
        )
        values.forEach { b.putFloat(it) }
        return b.array()
    }

    @Test fun decodesPositionFromInterleavedFloat32Layout() {
        val indexBytes = ByteBuffer.allocate(6).order(ByteOrder.LITTLE_ENDIAN)
            .putShort(0).putShort(1).putShort(2).array()
        val result = Gles3MeshUploader.decode(header(), vertices(), indexBytes)
        assertTrue(result.error ?: "expected valid mesh", result.valid)
        assertArrayEquals(floatArrayOf(-1f, 0f, 0f, 1f, 0f, 0f, 0f, 1f, 0f),
            result.data!!.positions, 0f)
        assertArrayEquals(shortArrayOf(0, 1, 2), result.data.indices)
    }

    @Test fun safelyConvertsSmallUInt32Indices() {
        val indexBytes = ByteBuffer.allocate(12).order(ByteOrder.LITTLE_ENDIAN)
            .putInt(0).putInt(1).putInt(2).array()
        val result = Gles3MeshUploader.decode(header(MeshIndexType.UINT32), vertices(), indexBytes)
        assertTrue(result.error ?: "expected valid mesh", result.valid)
        assertArrayEquals(shortArrayOf(0, 1, 2), result.data!!.indices)
    }

    @Test fun rejectsUInt32ValuesOutsideUInt16Fallback() {
        val indexBytes = ByteBuffer.allocate(12).order(ByteOrder.LITTLE_ENDIAN)
            .putInt(0).putInt(1).putInt(65_536).array()
        val result = Gles3MeshUploader.decode(header(MeshIndexType.UINT32), vertices(), indexBytes)
        assertFalse(result.valid)
        assertTrue(result.error!!.contains("UINT16"))
    }

    @Test fun rejectsMalformedLengthsAndNonFinitePositions() {
        val indexBytes = ByteBuffer.allocate(6).order(ByteOrder.LITTLE_ENDIAN)
            .putShort(0).putShort(1).putShort(2).array()
        assertFalse(Gles3MeshUploader.decode(header(), vertices().copyOf(71), indexBytes).valid)
        val badVertices = vertices().also {
            ByteBuffer.wrap(it).order(ByteOrder.LITTLE_ENDIAN).putFloat(0, Float.NaN)
        }
        assertFalse(Gles3MeshUploader.decode(header(), badVertices, indexBytes).valid)
    }

    @Test fun rejectsQuantizedDataUntilItsSemanticsAreDefined() {
        val h = header().copy(layout = MeshVertexLayout(
            MeshBinarySchema.ATTRIBUTE_POSITION, MeshVertexEncoding.QUANTIZED16, 6
        ), vertexBytes = 18)
        assertFalse(Gles3MeshUploader.decode(h, ByteArray(18), ByteArray(6)).valid)
    }
}
