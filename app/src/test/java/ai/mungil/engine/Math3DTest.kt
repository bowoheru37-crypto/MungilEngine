package ai.mungil.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI

class Math3DTest {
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

    @Test
    fun vec3DistanceSquaredAndLerpRemainAllocationFree() {
        val a = Vec3f(1f, 2f, 3f)
        val b = Vec3f(5f, 6f, 7f)
        assertEquals(48f, a.distanceSquaredTo(b), 1e-5f)

        val out = Vec3f()
        Vec3f.lerp(a, b, 0.25f, out)
        assertEquals(2f, out.x, 1e-5f)
        assertEquals(3f, out.y, 1e-5f)
        assertEquals(4f, out.z, 1e-5f)
    }

    @Test
    fun aabb3RayIntersectionAndContainmentHandleHitMissAndInvalidInputs() {
        val box = Aabb3f(-1f, -1f, -1f, 1f, 1f, 1f)
        assertTrue(box.containsPoint(0f, 0f, 0f))
        assertFalse(box.containsPoint(2f, 0f, 0f))

        val hitDist = box.intersectsRay(0f, 0f, -5f, 0f, 0f, 1f)
        assertEquals(4f, hitDist, 1e-5f)
        assertEquals(0f, box.intersectsRay(0f, 0f, 0f, 0f, 1f, 0f), 1e-5f)
        assertTrue(box.intersectsRay(0f, 0f, -5f, 0f, 0f, -1f) < 0f)
        assertTrue(box.intersectsRay(Float.NaN, 0f, -5f, 0f, 0f, 1f) < 0f)
        assertTrue(Aabb3f(2f, 0f, 0f, 1f, 1f, 1f).intersectsRay(0f, 0f, -5f, 0f, 0f, 1f) < 0f)
    }
}

