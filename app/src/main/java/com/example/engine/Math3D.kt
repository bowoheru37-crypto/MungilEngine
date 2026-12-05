package com.example.engine

import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

/**
 * Mutable, allocation-conscious 3D math primitives.
 * Use caller-owned output objects/arrays in hot paths; avoid constructing these
 * objects or matrices inside per-entity/per-vertex loops.
 */
class Vec3f(var x: Float = 0f, var y: Float = 0f, var z: Float = 0f) {
    fun set(nx: Float, ny: Float, nz: Float): Vec3f {
        x = nx; y = ny; z = nz
        return this
    }

    fun set(other: Vec3f): Vec3f = set(other.x, other.y, other.z)

    fun add(other: Vec3f): Vec3f {
        x += other.x; y += other.y; z += other.z
        return this
    }

    fun subtract(other: Vec3f): Vec3f {
        x -= other.x; y -= other.y; z -= other.z
        return this
    }

    fun scale(value: Float): Vec3f {
        x *= value; y *= value; z *= value
        return this
    }

    fun dot(other: Vec3f): Float = x * other.x + y * other.y + z * other.z

    fun lengthSquared(): Float = x * x + y * y + z * z

    fun normalize(epsilon: Float = 1e-8f): Vec3f {
        val safeEpsilon = if (epsilon.isFinite() && epsilon >= 0f) epsilon else 1e-8f
        if (!isFinite()) return set(0f, 0f, 0f)
        val maxComponent = max(abs(x), max(abs(y), abs(z)))
        if (maxComponent == 0f || maxComponent <= safeEpsilon / 1.7320508f) {
            return set(0f, 0f, 0f)
        }
        val sx = x / maxComponent
        val sy = y / maxComponent
        val sz = z / maxComponent
        val scaledLength = sqrt(sx * sx + sy * sy + sz * sz)
        if (!scaledLength.isFinite() || scaledLength <= 0f) return set(0f, 0f, 0f)
        return set(sx / scaledLength, sy / scaledLength, sz / scaledLength)
    }

    fun isFinite(): Boolean = x.isFinite() && y.isFinite() && z.isFinite()

    companion object {
        fun cross(a: Vec3f, b: Vec3f, out: Vec3f): Vec3f {
            val x = a.y * b.z - a.z * b.y
            val y = a.z * b.x - a.x * b.z
            val z = a.x * b.y - a.y * b.x
            return out.set(x, y, z)
        }

        fun subtract(a: Vec3f, b: Vec3f, out: Vec3f): Vec3f =
            out.set(a.x - b.x, a.y - b.y, a.z - b.z)
    }
}

/** Quaternion is stored as x,y,z,w. Rotation operations expect normalized inputs. */
class Quaternionf(
    var x: Float = 0f,
    var y: Float = 0f,
    var z: Float = 0f,
    var w: Float = 1f
) {
    fun identity(): Quaternionf {
        x = 0f; y = 0f; z = 0f; w = 1f
        return this
    }

    fun normalize(): Quaternionf {
        if (!isFinite()) return identity()
        val maxComponent = max(max(abs(x), abs(y)), max(abs(z), abs(w)))
        if (maxComponent <= 1e-8f) return identity()
        val sx = x / maxComponent
        val sy = y / maxComponent
        val sz = z / maxComponent
        val sw = w / maxComponent
        val scaledLength = sqrt(sx * sx + sy * sy + sz * sz + sw * sw)
        if (!scaledLength.isFinite() || scaledLength <= 0f) return identity()
        x = sx / scaledLength
        y = sy / scaledLength
        z = sz / scaledLength
        w = sw / scaledLength
        return this
    }

    fun setAxisAngle(axis: Vec3f, radians: Float): Quaternionf {
        if (!radians.isFinite() || !axis.isFinite()) return identity()
        val maxComponent = max(abs(axis.x), max(abs(axis.y), abs(axis.z)))
        if (maxComponent <= 1e-8f) return identity()
        val sx = axis.x / maxComponent
        val sy = axis.y / maxComponent
        val sz = axis.z / maxComponent
        val scaledLength = sqrt(sx * sx + sy * sy + sz * sz)
        if (!scaledLength.isFinite() || scaledLength <= 0f) return identity()
        val half = (radians % (2f * Math.PI.toFloat())) * 0.5f
        val sine = sin(half) / scaledLength
        x = sx * sine
        y = sy * sine
        z = sz * sine
        w = cos(half)
        return normalize()
    }

    fun isFinite(): Boolean = x.isFinite() && y.isFinite() && z.isFinite() && w.isFinite()

    companion object {
        /** Hamilton product: out = a * b. Output must not alias either input. */
        fun multiply(a: Quaternionf, b: Quaternionf, out: Quaternionf): Quaternionf {
            require(out !== a && out !== b) { "Quaternion output must not alias its inputs." }
            val ox = a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y
            val oy = a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x
            val oz = a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w
            val ow = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
            out.x = ox; out.y = oy; out.z = oz; out.w = ow
            return out
        }

        /** Rotate vector by a normalized quaternion without allocating a temporary vector. */
        fun rotateVector(q: Quaternionf, v: Vec3f, out: Vec3f): Vec3f {
            val tx = 2f * (q.y * v.z - q.z * v.y)
            val ty = 2f * (q.z * v.x - q.x * v.z)
            val tz = 2f * (q.x * v.y - q.y * v.x)
            return out.set(
                v.x + q.w * tx + (q.y * tz - q.z * ty),
                v.y + q.w * ty + (q.z * tx - q.x * tz),
                v.z + q.w * tz + (q.x * ty - q.y * tx)
            )
        }
    }
}

/** Column-major 4x4 matrix compatible with OpenGL-style clip-space conventions. */
class Mat4f {
    val values: FloatArray = FloatArray(16)

    init { identity() }

    fun identity(): Mat4f {
        values.fill(0f)
        values[0] = 1f; values[5] = 1f; values[10] = 1f; values[15] = 1f
        return this
    }

    fun isFinite(): Boolean {
        for (value in values) if (!value.isFinite()) return false
        return true
    }

    companion object {
        /** out = a * b. Output must be a distinct matrix to avoid hidden allocations. */
        fun multiply(out: Mat4f, a: Mat4f, b: Mat4f): Mat4f {
            require(out !== a && out !== b) { "Matrix output must not alias its inputs." }
            val av = a.values
            val bv = b.values
            val ov = out.values
            for (column in 0..3) {
                val offset = column * 4
                for (row in 0..3) {
                    ov[offset + row] =
                        av[row] * bv[offset] +
                        av[4 + row] * bv[offset + 1] +
                        av[8 + row] * bv[offset + 2] +
                        av[12 + row] * bv[offset + 3]
                }
            }
            return out
        }

        fun perspective(
            out: Mat4f,
            verticalFovRadians: Float,
            aspectRatio: Float,
            near: Float,
            far: Float
        ): Boolean {
            if (!verticalFovRadians.isFinite() || !aspectRatio.isFinite() ||
                !near.isFinite() || !far.isFinite() ||
                verticalFovRadians <= 0f || verticalFovRadians >= 3.13f ||
                aspectRatio <= 0f || near <= 0f || far <= near) return false

            val tangent = tan(verticalFovRadians.toDouble() * 0.5)
            if (!tangent.isFinite() || tangent <= 1e-12) return false
            val f = 1.0 / tangent
            val depth = near.toDouble() - far.toDouble()
            val m0 = f / aspectRatio.toDouble()
            val m5 = f
            val m10 = (far.toDouble() + near.toDouble()) / depth
            val m14 = (2.0 * far.toDouble() * near.toDouble()) / depth
            val maxFloat = Float.MAX_VALUE.toDouble()
            if (!m0.isFinite() || !m5.isFinite() || !m10.isFinite() || !m14.isFinite() ||
                abs(m0) > maxFloat || abs(m5) > maxFloat ||
                abs(m10) > maxFloat || abs(m14) > maxFloat) return false

            val values = out.values
            values.fill(0f)
            values[0] = m0.toFloat()
            values[5] = m5.toFloat()
            values[10] = m10.toFloat()
            values[11] = -1f
            values[14] = m14.toFloat()
            return out.isFinite()
        }

        fun fromTransform(
            out: Mat4f,
            position: Vec3f,
            rotation: Quaternionf,
            scale: Vec3f
        ): Boolean {
            if (!position.isFinite() || !rotation.isFinite() || !scale.isFinite()) return false
            val normSquared = rotation.x * rotation.x + rotation.y * rotation.y +
                rotation.z * rotation.z + rotation.w * rotation.w
            if (!normSquared.isFinite() || normSquared <= 1e-16f) return false
            val inverseNorm = 1f / sqrt(normSquared)
            val x = rotation.x * inverseNorm
            val y = rotation.y * inverseNorm
            val z = rotation.z * inverseNorm
            val w = rotation.w * inverseNorm
            val xx = x * x; val yy = y * y; val zz = z * z
            val xy = x * y; val xz = x * z; val yz = y * z
            val wx = w * x; val wy = w * y; val wz = w * z
            val m0 = (1f - 2f * (yy + zz)) * scale.x
            val m1 = (2f * (xy + wz)) * scale.x
            val m2 = (2f * (xz - wy)) * scale.x
            val m4 = (2f * (xy - wz)) * scale.y
            val m5 = (1f - 2f * (xx + zz)) * scale.y
            val m6 = (2f * (yz + wx)) * scale.y
            val m8 = (2f * (xz + wy)) * scale.z
            val m9 = (2f * (yz - wx)) * scale.z
            val m10 = (1f - 2f * (xx + yy)) * scale.z
            if (!m0.isFinite() || !m1.isFinite() || !m2.isFinite() ||
                !m4.isFinite() || !m5.isFinite() || !m6.isFinite() ||
                !m8.isFinite() || !m9.isFinite() || !m10.isFinite()) return false

            val m = out.values
            m[0] = m0; m[1] = m1; m[2] = m2; m[3] = 0f
            m[4] = m4; m[5] = m5; m[6] = m6; m[7] = 0f
            m[8] = m8; m[9] = m9; m[10] = m10; m[11] = 0f
            m[12] = position.x; m[13] = position.y; m[14] = position.z; m[15] = 1f
            return true
        }

        fun transformPoint(matrix: Mat4f, point: Vec3f, out: Vec3f): Boolean {
            val m = matrix.values
            val x = point.x; val y = point.y; val z = point.z
            if (!point.isFinite()) return false
            val tx = m[0] * x + m[4] * y + m[8] * z + m[12]
            val ty = m[1] * x + m[5] * y + m[9] * z + m[13]
            val tz = m[2] * x + m[6] * y + m[10] * z + m[14]
            val tw = m[3] * x + m[7] * y + m[11] * z + m[15]
            if (!tx.isFinite() || !ty.isFinite() || !tz.isFinite() ||
                !tw.isFinite() || abs(tw) <= 1e-8f) return false
            val resultX = tx / tw
            val resultY = ty / tw
            val resultZ = tz / tw
            if (!resultX.isFinite() || !resultY.isFinite() || !resultZ.isFinite()) return false
            out.set(resultX, resultY, resultZ)
            return true
        }
    }
}

/** Reusable mutable transform; caller owns and reuses the output matrix. */
class Transform3D(
    val position: Vec3f = Vec3f(),
    val rotation: Quaternionf = Quaternionf(),
    val scale: Vec3f = Vec3f(1f, 1f, 1f)
) {
    fun writeMatrix(out: Mat4f): Boolean = Mat4f.fromTransform(out, position, rotation, scale)
}
