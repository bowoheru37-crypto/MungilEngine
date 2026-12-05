package com.example.engine

/**
 * Bounded CPU reference skinning contract for RUN83.
 *
 * Matrices are column-major 4x4 transforms in mesh-local space. This reference
 * path supports rigid transforms and uniform scale; non-uniform scale requires
 * inverse-transpose normal matrices and is deliberately rejected by the caller
 * until that representation is part of the animation asset contract.
 */
object BoundedSkinning {
    const val MAX_BONES = 42
    const val INFLUENCES_PER_VERTEX = 4
    const val MATRIX_FLOATS = 16

    data class Input(
        val vertexCount: Int,
        val boneCount: Int,
        val bindPositions: FloatArray,
        val boneMatrices: FloatArray,
        val boneIndices: IntArray,
        val boneWeights: FloatArray
    )

    fun validate(input: Input): Boolean {
        if (input.vertexCount !in 1..65_535 || input.boneCount !in 1..MAX_BONES) return false
        if (input.bindPositions.size.toLong() != input.vertexCount.toLong() * 3L) return false
        if (input.boneMatrices.size.toLong() != input.boneCount.toLong() * MATRIX_FLOATS) return false
        val influenceCount = input.vertexCount.toLong() * INFLUENCES_PER_VERTEX
        if (input.boneIndices.size.toLong() != influenceCount ||
            input.boneWeights.size.toLong() != influenceCount) return false
        if (input.bindPositions.any { !it.isFinite() } || input.boneMatrices.any { !it.isFinite() }) return false

        for (vertex in 0 until input.vertexCount) {
            var totalWeight = 0f
            val base = vertex * INFLUENCES_PER_VERTEX
            for (influence in 0 until INFLUENCES_PER_VERTEX) {
                val index = input.boneIndices[base + influence]
                val weight = input.boneWeights[base + influence]
                if (index !in 0 until input.boneCount || !weight.isFinite() || weight < 0f) return false
                totalWeight += weight
            }
            if (!totalWeight.isFinite() || totalWeight <= 1e-6f || totalWeight > 1.001f) return false
        }
        return true
    }

    /**
     * Writes skinned positions into caller-owned output storage.
     * No per-vertex allocations occur. Returns false without writing when any
     * contract or output bound is invalid.
     */
    fun skinPositionsInto(input: Input, output: FloatArray): Boolean {
        if (!validate(input) || output.size < input.vertexCount * 3) return false
        for (vertex in 0 until input.vertexCount) {
            val p = vertex * 3
            val influenceBase = vertex * INFLUENCES_PER_VERTEX
            val x = input.bindPositions[p]
            val y = input.bindPositions[p + 1]
            val z = input.bindPositions[p + 2]
            var totalWeight = 0f
            var outX = 0f
            var outY = 0f
            var outZ = 0f
            for (j in 0 until INFLUENCES_PER_VERTEX) {
                val weight = input.boneWeights[influenceBase + j]
                if (weight == 0f) continue
                val matrixOffset = input.boneIndices[influenceBase + j] * MATRIX_FLOATS
                val m = input.boneMatrices
                val tx = m[matrixOffset] * x + m[matrixOffset + 4] * y +
                    m[matrixOffset + 8] * z + m[matrixOffset + 12]
                val ty = m[matrixOffset + 1] * x + m[matrixOffset + 5] * y +
                    m[matrixOffset + 9] * z + m[matrixOffset + 13]
                val tz = m[matrixOffset + 2] * x + m[matrixOffset + 6] * y +
                    m[matrixOffset + 10] * z + m[matrixOffset + 14]
                outX += tx * weight
                outY += ty * weight
                outZ += tz * weight
                totalWeight += weight
            }
            if (!totalWeight.isFinite() || totalWeight <= 1e-6f) return false
            val inverseWeight = 1f / totalWeight
            val finalX = outX * inverseWeight
            val finalY = outY * inverseWeight
            val finalZ = outZ * inverseWeight
            if (!finalX.isFinite() || !finalY.isFinite() || !finalZ.isFinite()) return false
            output[p] = finalX
            output[p + 1] = finalY
            output[p + 2] = finalZ
        }
        return true
    }
}
