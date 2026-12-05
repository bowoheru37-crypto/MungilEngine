package com.example.engine

/**
 * Immutable hardware limits queried from the current GLES context.
 * Invalid/zero driver reports are rejected; limits are never inflated to
 * make an unsupported feature appear available.
 */
data class Gles3HardwareLimits(
    val maxTextureSize: Int,
    val maxVertexAttributes: Int,
    val maxCombinedTextureUnits: Int
) {
    companion object {
        fun from(
            maxTextureSize: Int,
            maxVertexAttributes: Int,
            maxCombinedTextureUnits: Int
        ): Gles3HardwareLimits? {
            if (maxTextureSize < 64 || maxVertexAttributes < 8 ||
                maxCombinedTextureUnits < 1) return null
            return Gles3HardwareLimits(maxTextureSize, maxVertexAttributes, maxCombinedTextureUnits)
        }
    }
}
