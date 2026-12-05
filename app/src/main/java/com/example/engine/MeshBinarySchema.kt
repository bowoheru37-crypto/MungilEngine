package com.example.engine

/**
 * MSH1 mesh payload schema intended to be wrapped by BinaryAssetContainer.
 * All integers and IEEE-754 floats are little-endian. Validation is import-time,
 * never part of the render loop.
 */
enum class MeshVertexEncoding(val wireId: Int, val scalarBytes: Int) {
    FLOAT32(0, 4),
    QUANTIZED16(1, 2);

    companion object {
        fun fromWireId(id: Int): MeshVertexEncoding? = entries.firstOrNull { it.wireId == id }
    }
}

enum class MeshIndexType(val wireId: Int, val bytes: Int) {
    UINT16(2, 2),
    UINT32(4, 4);

    companion object {
        fun fromWireId(id: Int): MeshIndexType? = entries.firstOrNull { it.wireId == id }
    }
}

data class MeshVertexLayout(
    val attributes: Int,
    val encoding: MeshVertexEncoding,
    val strideBytes: Int
) {
    val hasPosition: Boolean get() = attributes and MeshBinarySchema.ATTRIBUTE_POSITION != 0
    val hasNormal: Boolean get() = attributes and MeshBinarySchema.ATTRIBUTE_NORMAL != 0
    val hasTangent: Boolean get() = attributes and MeshBinarySchema.ATTRIBUTE_TANGENT != 0
    val hasUv0: Boolean get() = attributes and MeshBinarySchema.ATTRIBUTE_UV0 != 0
}

data class MeshBinaryHeader(
    val version: Int,
    val vertexCount: Int,
    val indexCount: Int,
    val layout: MeshVertexLayout,
    val indexType: MeshIndexType,
    val vertexBytes: Int,
    val indexBytes: Int,
    val positionMin: FloatArray,
    val positionMax: FloatArray
)

data class MeshBinaryInspection(val header: MeshBinaryHeader?, val error: String?) {
    val valid: Boolean get() = header != null && error == null
}

/** Bounded MSH1 schema. Fixed header includes position quantization bounds. */
object MeshBinarySchema {
    const val HEADER_BYTES = 60
    const val VERSION = 1
    const val ATTRIBUTE_POSITION = 1
    const val ATTRIBUTE_NORMAL = 2
    const val ATTRIBUTE_TANGENT = 4
    const val ATTRIBUTE_UV0 = 8
    private const val REQUIRED_ATTRIBUTES = ATTRIBUTE_POSITION
    private const val ALLOWED_ATTRIBUTES = ATTRIBUTE_POSITION or ATTRIBUTE_NORMAL or ATTRIBUTE_TANGENT or ATTRIBUTE_UV0
    const val MAX_VERTICES = 1_000_000
    const val MAX_INDICES = 3_000_000
    const val MAX_PAYLOAD_BYTES = 16 * 1024 * 1024
    private val MAGIC = byteArrayOf(0x4d, 0x53, 0x48, 0x31) // MSH1

    fun layout(attributes: Int, encoding: MeshVertexEncoding): MeshVertexLayout? {
        if (attributes and REQUIRED_ATTRIBUTES != REQUIRED_ATTRIBUTES ||
            attributes and ALLOWED_ATTRIBUTES.inv() != 0) return null
        val scalar = encoding.scalarBytes
        var stride = 3 * scalar // position
        if (attributes and ATTRIBUTE_NORMAL != 0) stride += 3 * scalar
        if (attributes and ATTRIBUTE_TANGENT != 0) stride += 4 * scalar
        if (attributes and ATTRIBUTE_UV0 != 0) stride += 2 * scalar
        return MeshVertexLayout(attributes, encoding, stride)
    }

    /**
     * Validates an MSH1 payload without allocating per-vertex objects.
     * Float32 attributes must be finite; every index must reference an existing vertex.
     */
    fun inspect(payload: ByteArray): MeshBinaryInspection {
        fun invalid(reason: String) = MeshBinaryInspection(null, reason)
        if (payload.size < HEADER_BYTES) return invalid("Truncated MSH1 header.")
        if (payload.size > MAX_PAYLOAD_BYTES) return invalid("Mesh payload exceeds limit.")
        for (i in MAGIC.indices) if (payload[i] != MAGIC[i]) return invalid("Invalid MSH1 magic.")
        val version = u16(payload, 4)
        if (version != VERSION) return invalid("Unsupported MSH1 version.")
        val flags = u16(payload, 6)
        if (flags != 0) return invalid("Unknown MSH1 flags.")
        val vertexCountLong = u32(payload, 8)
        val indexCountLong = u32(payload, 12)
        if (vertexCountLong !in 1..MAX_VERTICES.toLong()) return invalid("Invalid vertex count.")
        if (indexCountLong !in 1..MAX_INDICES.toLong()) return invalid("Invalid index count.")
        val attributes = u32(payload, 16).toInt()
        val encoding = MeshVertexEncoding.fromWireId(payload[20].toInt() and 0xff)
            ?: return invalid("Unknown vertex encoding.")
        val indexType = MeshIndexType.fromWireId(payload[21].toInt() and 0xff)
            ?: return invalid("Unknown index type.")
        val stride = u16(payload, 22)
        val vertexBytesLong = u32(payload, 24)
        val indexBytesLong = u32(payload, 28)
        if (u32(payload, 32) != 0L) return invalid("Reserved header field must be zero.")
        val layout = layout(attributes, encoding) ?: return invalid("Invalid vertex attributes.")
        if (stride != layout.strideBytes) return invalid("Vertex stride does not match layout.")
        val expectedVertexBytes = vertexCountLong * stride
        val expectedIndexBytes = indexCountLong * indexType.bytes
        if (vertexBytesLong != expectedVertexBytes || indexBytesLong != expectedIndexBytes) {
            return invalid("Buffer lengths do not match counts and layout.")
        }
        val total = HEADER_BYTES.toLong() + vertexBytesLong + indexBytesLong
        if (total != payload.size.toLong() || total > MAX_PAYLOAD_BYTES) {
            return invalid("Mesh payload length mismatch or limit exceeded.")
        }
        val min = FloatArray(3)
        val max = FloatArray(3)
        for (axis in 0..2) {
            min[axis] = f32(payload, 36 + axis * 4)
            max[axis] = f32(payload, 48 + axis * 4)
            if (!min[axis].isFinite() || !max[axis].isFinite() || min[axis] > max[axis]) {
                return invalid("Invalid position quantization bounds.")
            }
        }
        val vertexStart = HEADER_BYTES
        if (encoding == MeshVertexEncoding.FLOAT32) {
            var offset = vertexStart
            val scalarCount = stride / 4
            repeat(vertexCountLong.toInt() * scalarCount) {
                if (!f32(payload, offset).isFinite()) return invalid("Non-finite vertex attribute.")
                offset += 4
            }
        }
        val indexStart = vertexStart + vertexBytesLong.toInt()
        val vertexCount = vertexCountLong.toInt()
        for (i in 0 until indexCountLong.toInt()) {
            val offset = indexStart + i * indexType.bytes
            val index = if (indexType == MeshIndexType.UINT16) u16(payload, offset).toLong()
                else u32(payload, offset)
            if (index >= vertexCount.toLong()) return invalid("Index references a missing vertex.")
        }
        return MeshBinaryInspection(
            MeshBinaryHeader(
                version, vertexCount, indexCountLong.toInt(), layout, indexType,
                vertexBytesLong.toInt(), indexBytesLong.toInt(), min, max
            ),
            null
        )
    }

    private fun u16(data: ByteArray, offset: Int): Int =
        (data[offset].toInt() and 0xff) or ((data[offset + 1].toInt() and 0xff) shl 8)

    private fun u32(data: ByteArray, offset: Int): Long =
        (data[offset].toLong() and 0xffL) or
            ((data[offset + 1].toLong() and 0xffL) shl 8) or
            ((data[offset + 2].toLong() and 0xffL) shl 16) or
            ((data[offset + 3].toLong() and 0xffL) shl 24)

    private fun f32(data: ByteArray, offset: Int): Float =
        java.lang.Float.intBitsToFloat(u32(data, offset).toInt())
}
