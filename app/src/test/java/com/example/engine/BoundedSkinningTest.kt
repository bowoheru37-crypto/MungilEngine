package com.example.engine

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BoundedSkinningTest {
    private fun identity() = floatArrayOf(
        1f, 0f, 0f, 0f,
        0f, 1f, 0f, 0f,
        0f, 0f, 1f, 0f,
        0f, 0f, 0f, 1f
    )

    private fun translated(x: Float, y: Float, z: Float) = identity().also {
        it[12] = x
        it[13] = y
        it[14] = z
    }

    private fun input(
        matrices: FloatArray = identity(),
        indices: IntArray = intArrayOf(0, 0, 0, 0),
        weights: FloatArray = floatArrayOf(1f, 0f, 0f, 0f),
        positions: FloatArray = floatArrayOf(1f, 2f, 3f)
    ) = BoundedSkinning.Input(
        vertexCount = 1,
        boneCount = matrices.size / 16,
        bindPositions = positions,
        boneMatrices = matrices,
        boneIndices = indices,
        boneWeights = weights
    )

    @Test
    fun identityTransformPreservesPosition() {
        val output = FloatArray(3)
        assertTrue(BoundedSkinning.skinPositionsInto(input(), output))
        assertArrayEquals(floatArrayOf(1f, 2f, 3f), output, 0.0001f)
    }

    @Test
    fun translationTransformsPosition() {
        val output = FloatArray(3)
        assertTrue(BoundedSkinning.skinPositionsInto(input(translated(4f, -1f, 2f)), output))
        assertArrayEquals(floatArrayOf(5f, 1f, 5f), output, 0.0001f)
    }

    @Test
    fun blendsTwoBoneInfluencesAndNormalizesWeights() {
        val matrices = translated(2f, 0f, 0f) + translated(6f, 0f, 0f)
        val data = input(
            matrices = matrices,
            indices = intArrayOf(0, 1, 0, 0),
            weights = floatArrayOf(0.25f, 0.75f, 0f, 0f)
        )
        val output = FloatArray(3)
        assertTrue(BoundedSkinning.skinPositionsInto(data, output))
        assertArrayEquals(floatArrayOf(6f, 2f, 3f), output, 0.0001f)
    }

    @Test
    fun rejectsOutOfRangeBoneIndexAndNonFiniteWeight() {
        assertFalse(BoundedSkinning.validate(input(indices = intArrayOf(1, 0, 0, 0))))
        assertFalse(BoundedSkinning.validate(input(weights = floatArrayOf(Float.NaN, 0f, 0f, 0f))))
    }

    @Test
    fun rejectsBadWeightSumAndOversizedSkeleton() {
        assertFalse(BoundedSkinning.validate(input(weights = floatArrayOf(0.8f, 0.8f, 0f, 0f))))
        val matrices = FloatArray((BoundedSkinning.MAX_BONES + 1) * 16)
        assertFalse(BoundedSkinning.validate(input(matrices = matrices)))
    }

    @Test
    fun rejectsMismatchedArraysAndInsufficientOutput() {
        val malformed = input(positions = floatArrayOf(1f, 2f))
        assertFalse(BoundedSkinning.validate(malformed))
        assertFalse(BoundedSkinning.skinPositionsInto(input(), FloatArray(2)))
    }

    @Test
    fun rejectsNonFiniteMatrixAndPosition() {
        val matrix = identity().also { it[0] = Float.POSITIVE_INFINITY }
        assertFalse(BoundedSkinning.validate(input(matrices = matrix)))
        assertFalse(BoundedSkinning.validate(input(positions = floatArrayOf(Float.NaN, 0f, 0f))))
    }
}
