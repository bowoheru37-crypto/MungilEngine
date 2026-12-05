package com.example.engine

/**
 * Caller-owned axis-aligned bounds. Coordinates are world-space and min must
 * not exceed max on any axis.
 */
data class Aabb3f(
    val minX: Float,
    val minY: Float,
    val minZ: Float,
    val maxX: Float,
    val maxY: Float,
    val maxZ: Float
) {
    fun isValid(): Boolean =
        minX.isFinite() && minY.isFinite() && minZ.isFinite() &&
            maxX.isFinite() && maxY.isFinite() && maxZ.isFinite() &&
            minX <= maxX && minY <= maxY && minZ <= maxZ
}

/**
 * Six normalized world-space clip planes extracted from a column-major
 * OpenGL/WebGL clip-space view-projection matrix (-w..w on X/Y/Z).
 *
 * Updating and testing bounds reuses fixed storage and performs no allocation.
 * This is a conservative CPU visibility test; it does not replace occlusion
 * culling or GPU clipping.
 */
class Frustum3D {
    // Plane layout: a,b,c,d for left, right, bottom, top, near, far.
    private val planes = FloatArray(24)
    var isValid: Boolean = false
        private set

    fun invalidate() { isValid = false }

    fun update(viewProjection: Mat4f): Boolean {
        isValid = false
        if (!viewProjection.isFinite()) return false
        val m = viewProjection.values

        // Matrix rows are gathered from column-major storage.
        setPlane(0, m[3] + m[0], m[7] + m[4], m[11] + m[8], m[15] + m[12])
        setPlane(1, m[3] - m[0], m[7] - m[4], m[11] - m[8], m[15] - m[12])
        setPlane(2, m[3] + m[1], m[7] + m[5], m[11] + m[9], m[15] + m[13])
        setPlane(3, m[3] - m[1], m[7] - m[5], m[11] - m[9], m[15] - m[13])
        setPlane(4, m[3] + m[2], m[7] + m[6], m[11] + m[10], m[15] + m[14])
        setPlane(5, m[3] - m[2], m[7] - m[6], m[11] - m[10], m[15] - m[14])

        for (plane in 0 until 6) {
            val offset = plane * 4
            val a = planes[offset]
            val b = planes[offset + 1]
            val c = planes[offset + 2]
            val d = planes[offset + 3]
            val lengthSquared = a * a + b * b + c * c
            if (!lengthSquared.isFinite() || lengthSquared <= 1e-20f || !d.isFinite()) return false
            val inverseLength = 1f / kotlin.math.sqrt(lengthSquared)
            planes[offset] = a * inverseLength
            planes[offset + 1] = b * inverseLength
            planes[offset + 2] = c * inverseLength
            planes[offset + 3] = d * inverseLength
        }
        isValid = true
        return true
    }

    /** Returns false for invalid bounds or an invalid frustum. */
    fun intersects(bounds: Aabb3f): Boolean =
        intersects(bounds.minX, bounds.minY, bounds.minZ, bounds.maxX, bounds.maxY, bounds.maxZ)

    /** Allocation-free overload for render-loop callers. */
    fun intersects(minX: Float, minY: Float, minZ: Float, maxX: Float, maxY: Float, maxZ: Float): Boolean {
        if (!isValid || !minX.isFinite() || !minY.isFinite() || !minZ.isFinite() ||
            !maxX.isFinite() || !maxY.isFinite() || !maxZ.isFinite() ||
            minX > maxX || minY > maxY || minZ > maxZ) return false
        for (plane in 0 until 6) {
            val offset = plane * 4
            val a = planes[offset]
            val b = planes[offset + 1]
            val c = planes[offset + 2]
            val d = planes[offset + 3]
            val px = if (a >= 0f) maxX else minX
            val py = if (b >= 0f) maxY else minY
            val pz = if (c >= 0f) maxZ else minZ
            if (a * px + b * py + c * pz + d < 0f) return false
        }
        return true
    }

    private fun setPlane(index: Int, a: Float, b: Float, c: Float, d: Float) {
        val offset = index * 4
        planes[offset] = a
        planes[offset + 1] = b
        planes[offset + 2] = c
        planes[offset + 3] = d
    }
}
