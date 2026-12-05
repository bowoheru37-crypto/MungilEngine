package com.example.engine

import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Bounded bridge from the validated MSH1 CPU staging representation to the
 * current GLES3 position-only indexed draw path.
 *
 * This first adapter intentionally accepts Float32 positions and converts
 * UINT32 indices only when every vertex/index fits the backend's UINT16 limit.
 * QUANTIZED16 is rejected until its attribute quantization semantics are
 * versioned; silently interpreting it as normalized or signed data is unsafe.
 */
data class Gles3MeshDecodeResult(
    val data: Gles3MeshUploadData?,
    val error: String?
) {
    val valid: Boolean get() = data != null && error == null
}

data class Gles3MeshUploadData(
    val positions: FloatArray,
    val indices: ShortArray
)

/** CPU-only decoder. Call on an asset worker; call upload() on the GL thread. */
object Gles3MeshUploader {
    const val MAX_BACKEND_VERTICES = 65_535
    const val MAX_BACKEND_INDICES = 196_605

    fun decode(
        header: MeshBinaryHeader,
        vertexBytes: ByteArray,
        indexBytes: ByteArray
    ): Gles3MeshDecodeResult {
        fun invalid(reason: String) = Gles3MeshDecodeResult(null, reason)

        if (header.version != MeshBinarySchema.VERSION ||
            header.vertexCount !in 1..MAX_BACKEND_VERTICES ||
            header.indexCount !in 3..MAX_BACKEND_INDICES ||
            header.indexCount % 3 != 0) return invalid("Mesh counts exceed the GLES3 slice limits.")
        if (!header.layout.hasPosition || header.layout.strideBytes < 12 ||
            header.layout.strideBytes % 4 != 0 ||
            header.layout.encoding != MeshVertexEncoding.FLOAT32) {
            return invalid("GLES3 slice requires Float32 position attributes.")
        }
        val expectedVertexBytes = header.vertexCount.toLong() * header.layout.strideBytes
        val expectedIndexBytes = header.indexCount.toLong() * header.indexType.bytes
        if (expectedVertexBytes != header.vertexBytes.toLong() ||
            expectedIndexBytes != header.indexBytes.toLong() ||
            vertexBytes.size != header.vertexBytes ||
            indexBytes.size != header.indexBytes) return invalid("Mesh staging byte lengths do not match the MSH1 header.")

        val positions = FloatArray(header.vertexCount * 3)
        val vertices = ByteBuffer.wrap(vertexBytes).order(ByteOrder.LITTLE_ENDIAN)
        for (vertex in 0 until header.vertexCount) {
            val offset = vertex * header.layout.strideBytes
            for (axis in 0..2) {
                val value = vertices.getFloat(offset + axis * 4)
                if (!value.isFinite()) return invalid("Mesh contains a non-finite position.")
                positions[vertex * 3 + axis] = value
            }
        }

        val indices = ShortArray(header.indexCount)
        val source = ByteBuffer.wrap(indexBytes).order(ByteOrder.LITTLE_ENDIAN)
        for (i in indices.indices) {
            val index = when (header.indexType) {
                MeshIndexType.UINT16 -> source.getShort(i * 2).toInt() and 0xffff
                MeshIndexType.UINT32 -> {
                    val value = source.getInt(i * 4).toLong() and 0xffff_ffffL
                    if (value > 0xffffL) return invalid("UINT32 index exceeds the GLES3 UINT16 fallback range.")
                    value.toInt()
                }
            }
            if (index >= header.vertexCount) return invalid("Mesh index references a missing vertex.")
            indices[i] = index.toShort()
        }
        return Gles3MeshDecodeResult(Gles3MeshUploadData(positions, indices), null)
    }

    /** Must be invoked on the owning EGL context thread. */
    fun upload(
        backend: Gles3RenderBackend,
        header: MeshBinaryHeader,
        vertexBytes: ByteArray,
        indexBytes: ByteArray
    ): Int? {
        val decoded = decode(header, vertexBytes, indexBytes)
        val data = decoded.data ?: return null
        return backend.uploadPositionMesh(data.positions, data.indices)
    }
}
