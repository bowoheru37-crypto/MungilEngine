package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI

class Math3DTest {
    @Test
    fun vectorNormalizationHandlesExtremeFiniteComponents() {
        val vector = Vec3f(Float.MAX_VALUE, Float.MAX_VALUE, 0f).normalize()
        assertTrue(vector.isFinite())
        assertEquals(1f, vector.lengthSquared(), 1e-5f)
    }

    @Test
    fun quaternionAxisAngleHandlesExtremeFiniteAxis() {
        val quaternion = Quaternionf().setAxisAngle(
            Vec3f(Float.MAX_VALUE, 0f, 0f),
            (PI / 2.0).toFloat()
        )
        assertTrue(quaternion.isFinite())
        assertEquals(1f, quaternion.x * quaternion.x + quaternion.y * quaternion.y +
            quaternion.z * quaternion.z + quaternion.w * quaternion.w, 1e-5f)
    }

    @Test
    fun perspectiveFailureLeavesOutputUnchanged() {
        val matrix = Mat4f()
        matrix.values[12] = 17f
        val before = matrix.values.copyOf()
        assertFalse(Mat4f.perspective(
            matrix, 1f, 1f, Float.MAX_VALUE * 0.75f, Float.MAX_VALUE
        ))
        assertTrue(before.contentEquals(matrix.values))
    }

    @Test
    fun transformPointFailureDoesNotCorruptOutput() {
        val matrix = Mat4f()
        matrix.values[0] = Float.MAX_VALUE
        val out = Vec3f(7f, 8f, 9f)
        assertFalse(Mat4f.transformPoint(matrix, Vec3f(2f, 1f, 1f), out))
        assertEquals(7f, out.x, 0f)
        assertEquals(8f, out.y, 0f)
        assertEquals(9f, out.z, 0f)
    }

    @Test
    fun transformMatrixOverflowLeavesOutputUnchanged() {
        val matrix = Mat4f()
        matrix.values[12] = 23f
        val before = matrix.values.copyOf()
        assertFalse(Mat4f.fromTransform(
            matrix,
            Vec3f(),
            Quaternionf(Float.MAX_VALUE, 0f, 0f, Float.MAX_VALUE),
            Vec3f(1f, 1f, 1f)
        ))
        assertTrue(before.contentEquals(matrix.values))
    }

    @Test
    fun vectorCrossProductIsOrthogonal() {
        val out = Vec3f()
        Vec3f.cross(Vec3f(1f, 0f, 0f), Vec3f(0f, 1f, 0f), out)
        assertEquals(0f, out.x, 1e-6f)
        assertEquals(0f, out.y, 1e-6f)
        assertEquals(1f, out.z, 1e-6f)
    }

    @Test
    fun zeroVectorNormalizationRemainsFinite() {
        val vector = Vec3f().normalize()
        assertEquals(0f, vector.lengthSquared(), 0f)
        assertTrue(vector.isFinite())
    }

    @Test
    fun quaternionRotatesVectorAroundZAxis() {
        val q = Quaternionf().setAxisAngle(Vec3f(0f, 0f, 1f), (PI / 2.0).toFloat())
        val out = Vec3f()
        Quaternionf.rotateVector(q, Vec3f(1f, 0f, 0f), out)
        assertEquals(0f, out.x, 1e-5f)
        assertEquals(1f, out.y, 1e-5f)
        assertEquals(0f, out.z, 1e-5f)
    }

    @Test
    fun quaternionProductPreservesExpectedRotation() {
        val a = Quaternionf().setAxisAngle(Vec3f(0f, 0f, 1f), (PI / 2.0).toFloat())
        val identity = Quaternionf()
        val out = Quaternionf()
        Quaternionf.multiply(a, identity, out)
        assertEquals(a.x, out.x, 1e-6f)
        assertEquals(a.y, out.y, 1e-6f)
        assertEquals(a.z, out.z, 1e-6f)
        assertEquals(a.w, out.w, 1e-6f)
    }

    @Test
    fun transformMatrixAppliesScaleAndTranslation() {
        val transform = Transform3D(
            position = Vec3f(10f, 20f, 30f),
            scale = Vec3f(2f, 3f, 4f)
        )
        val matrix = Mat4f()
        assertTrue(transform.writeMatrix(matrix))
        val out = Vec3f()
        assertTrue(Mat4f.transformPoint(matrix, Vec3f(1f, 1f, 1f), out))
        assertEquals(12f, out.x, 1e-5f)
        assertEquals(23f, out.y, 1e-5f)
        assertEquals(34f, out.z, 1e-5f)
    }

    @Test
    fun perspectiveRejectsInvalidClipPlanes() {
        val matrix = Mat4f()
        assertFalse(Mat4f.perspective(matrix, 1f, 1f, 10f, 1f))
        assertFalse(Mat4f.perspective(matrix, Float.NaN, 1f, 0.1f, 100f))
    }

    @Test
    fun perspectiveProducesFiniteColumnMajorMatrix() {
        val matrix = Mat4f()
        assertTrue(Mat4f.perspective(matrix, (PI / 2.0).toFloat(), 2f, 0.1f, 100f))
        assertTrue(matrix.isFinite())
        assertEquals(0f, matrix.values[11] + 1f, 0f)
        assertEquals(-1f, matrix.values[11], 0f)
    }

    @Test
    fun matrixMultiplyCombinesTranslationAndScale() {
        val translation = Mat4f()
        translation.values[12] = 3f
        val scale = Mat4f()
        scale.values[0] = 2f
        scale.values[5] = 2f
        scale.values[10] = 2f
        val combined = Mat4f()
        Mat4f.multiply(combined, translation, scale)
        val out = Vec3f()
        assertTrue(Mat4f.transformPoint(combined, Vec3f(1f, 1f, 1f), out))
        assertEquals(5f, out.x, 1e-5f)
        assertEquals(2f, out.y, 1e-5f)
        assertEquals(2f, out.z, 1e-5f)
    }

    @Test
    fun transformMatrixNormalizesNonUnitQuaternion() {
        val rotation = Quaternionf().setAxisAngle(
            Vec3f(0f, 0f, 1f),
            (PI / 2.0).toFloat()
        )
        rotation.x *= 2f
        rotation.y *= 2f
        rotation.z *= 2f
        rotation.w *= 2f
        val matrix = Mat4f()
        assertTrue(Mat4f.fromTransform(matrix, Vec3f(), rotation, Vec3f(1f, 1f, 1f)))
        val out = Vec3f()
        assertTrue(Mat4f.transformPoint(matrix, Vec3f(1f, 0f, 0f), out))
        assertEquals(0f, out.x, 1e-5f)
        assertEquals(1f, out.y, 1e-5f)
    }

    @Test
    fun transformMatrixRejectsZeroQuaternion() {
        assertFalse(
            Mat4f.fromTransform(
                Mat4f(),
                Vec3f(),
                Quaternionf(0f, 0f, 0f, 0f),
                Vec3f(1f, 1f, 1f)
            )
        )
    }
}
