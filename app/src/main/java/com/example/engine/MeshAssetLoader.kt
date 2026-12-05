package com.example.engine

/**
 * CPU-side MGB3/MSH1 mesh import gate.
 *
 * The loader validates both envelopes before copying into caller-owned staging
 * buffers. It never creates GPU resources and must run on an asset worker thread.
 * Quantized vertex bytes are preserved verbatim; semantic dequantization is kept
 * out of this layer until each attribute's quantization contract is versioned.
 */
data class MeshAssetLoadResult(
    val mesh: MeshBinaryHeader?,
    val vertexBytesWritten: Int,
    val indexBytesWritten: Int,
    val error: String?
) {
    val valid: Boolean get() = mesh != null && error == null
}

object MeshAssetLoader {
    fun load(
        container: ByteArray,
        vertexDestination: ByteArray,
        indexDestination: ByteArray
    ): MeshAssetLoadResult {
        fun invalid(reason: String) = MeshAssetLoadResult(null, 0, 0, reason)

        val asset = BinaryAssetContainer.inspect(container)
        val assetHeader = asset.header ?: return invalid(asset.error ?: "Invalid asset container.")
        if (!asset.valid) return invalid(asset.error ?: "Invalid asset container.")
        if (assetHeader.type != BinaryAssetType.MESH) return invalid("MGB3 asset is not a mesh.")
        if (assetHeader.flags and BinaryAssetContainer.FLAG_COMPRESSED != 0) {
            return invalid("Compressed mesh payload is not supported by this loader.")
        }

        val payloadOffset = BinaryAssetContainer.HEADER_BYTES
        val payloadLength = assetHeader.payloadLength
        if (payloadLength < MeshBinarySchema.HEADER_BYTES) return invalid("Truncated MSH1 payload.")

        // MSH1 inspection currently accepts a payload byte array. Keep this import
        // path bounded by the 16 MiB container limit and avoid per-vertex objects.
        val payload = ByteArray(payloadLength)
        container.copyInto(payload, 0, payloadOffset, payloadOffset + payloadLength)
        val meshInspection = MeshBinarySchema.inspect(payload)
        val mesh = meshInspection.header ?: return invalid(meshInspection.error ?: "Invalid mesh payload.")
        if (!meshInspection.valid) return invalid(meshInspection.error ?: "Invalid mesh payload.")
        if (vertexDestination.size < mesh.vertexBytes || indexDestination.size < mesh.indexBytes) {
            return invalid("CPU staging buffers are too small.")
        }

        val vertexStart = payloadOffset + MeshBinarySchema.HEADER_BYTES
        val indexStart = vertexStart + mesh.vertexBytes
        container.copyInto(vertexDestination, 0, vertexStart, indexStart)
        container.copyInto(indexDestination, 0, indexStart, indexStart + mesh.indexBytes)
        return MeshAssetLoadResult(mesh, mesh.vertexBytes, mesh.indexBytes, null)
    }
}
