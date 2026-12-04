package com.example.engine

/** Camera state is mutable and caller-owned. Matrices are written into reusable storage. */
class Camera3D(
    val position: Vec3f = Vec3f(0f, 0f, 5f),
    val target: Vec3f = Vec3f(),
    val up: Vec3f = Vec3f(0f, 1f, 0f),
    var verticalFovRadians: Float = 1.0471976f,
    var nearPlane: Float = 0.1f,
    var farPlane: Float = 1000f
) {
    val viewMatrix = Mat4f()
    val projectionMatrix = Mat4f()
    val viewProjectionMatrix = Mat4f()
    val frustum = Frustum3D()
    private val forward = Vec3f()
    private val right = Vec3f()
    private val correctedUp = Vec3f()
    var isUpdated: Boolean = false
        private set

    fun update(aspectRatio: Float): Boolean {
        isUpdated = false
        if (!position.isFinite() || !target.isFinite() || !up.isFinite()) return false
        if (!Mat4f.perspective(projectionMatrix, verticalFovRadians, aspectRatio, nearPlane, farPlane)) return false
        Vec3f.subtract(target, position, forward)
        if (forward.lengthSquared() <= 1e-12f) return false
        forward.normalize()
        Vec3f.cross(forward, up, right)
        if (right.lengthSquared() <= 1e-12f) return false
        right.normalize()
        Vec3f.cross(right, forward, correctedUp).normalize()
        val m = viewMatrix.values
        m[0] = right.x; m[1] = correctedUp.x; m[2] = -forward.x; m[3] = 0f
        m[4] = right.y; m[5] = correctedUp.y; m[6] = -forward.y; m[7] = 0f
        m[8] = right.z; m[9] = correctedUp.z; m[10] = -forward.z; m[11] = 0f
        m[12] = -right.dot(position)
        m[13] = -correctedUp.dot(position)
        m[14] = forward.dot(position)
        m[15] = 1f
        Mat4f.multiply(viewProjectionMatrix, projectionMatrix, viewMatrix)
        isUpdated = viewMatrix.isFinite() && viewProjectionMatrix.isFinite() &&
            frustum.update(viewProjectionMatrix)
        return isUpdated
    }
}

data class RendererCapabilities3D(
    val backendName: String,
    val maxTextureSize: Int,
    val maxVertexAttributes: Int,
    val supportsDepthTexture: Boolean,
    val supportsInstancing: Boolean,
    val supportsUIntIndices: Boolean
) {
    fun isValid(): Boolean = backendName.isNotBlank() && maxTextureSize >= 64 &&
        maxVertexAttributes >= 8
}

/**
 * Backend contract. Implementations own GPU objects and must be called on their
 * graphics context thread. Matrix storage is read-only and valid for the call only.
 */
interface RenderBackend3D {
    val capabilities: RendererCapabilities3D
    fun beginFrame(clearR: Float, clearG: Float, clearB: Float, clearA: Float, clearDepth: Float)
    fun drawBatch(meshHandle: Int, materialHandle: Int, modelMatrices: FloatArray, matrixOffset: Int, instanceCount: Int, camera: Camera3D)
    fun endFrame()
}

/**
 * Bounded renderer submission queue. No per-submit object allocation, sorting,
 * I/O, shader compilation or GPU resource creation occurs in render().
 * Adjacent compatible visible commands are coalesced into one backend batch.
 */
class Renderer3D(
    private val backend: RenderBackend3D,
    val maxCommands: Int = 256
) {
    private val meshHandles = IntArray(maxCommands)
    private val materialHandles = IntArray(maxCommands)
    private val matrices = FloatArray(maxCommands * 16)
    private val bounded = BooleanArray(maxCommands)
    private val minBounds = FloatArray(maxCommands * 3)
    private val maxBounds = FloatArray(maxCommands * 3)
    private var commandCount = 0
    private var frameOpen = false

    init {
        require(maxCommands in 1..4096)
        require(backend.capabilities.isValid())
    }

    val queuedCommands: Int get() = commandCount

    fun beginFrame(): Boolean {
        if (frameOpen) return false
        commandCount = 0
        frameOpen = true
        return true
    }

    /** Copies the model matrix; unbounded legacy submissions remain visible. */
    fun submit(meshHandle: Int, materialHandle: Int, model: Mat4f): Boolean =
        submitInternal(meshHandle, materialHandle, model, null)

    /** Copies the model matrix and world-space AABB for conservative CPU culling. */
    fun submit(meshHandle: Int, materialHandle: Int, model: Mat4f, bounds: Aabb3f): Boolean =
        submitInternal(meshHandle, materialHandle, model, bounds)

    private fun submitInternal(meshHandle: Int, materialHandle: Int, model: Mat4f, bounds: Aabb3f?): Boolean {
        if (!frameOpen || commandCount >= maxCommands || meshHandle <= 0 ||
            materialHandle <= 0 || !model.isFinite() || (bounds != null && !bounds.isValid())) return false
        val index = commandCount
        meshHandles[index] = meshHandle
        materialHandles[index] = materialHandle
        model.values.copyInto(matrices, index * 16)
        bounded[index] = bounds != null
        if (bounds != null) {
            val offset = index * 3
            minBounds[offset] = bounds.minX; minBounds[offset + 1] = bounds.minY; minBounds[offset + 2] = bounds.minZ
            maxBounds[offset] = bounds.maxX; maxBounds[offset + 1] = bounds.maxY; maxBounds[offset + 2] = bounds.maxZ
        }
        commandCount++
        return true
    }

    /** Returns false for invalid camera/frame state. Backend exceptions propagate. */
    fun render(camera: Camera3D): Boolean {
        if (!frameOpen || !camera.isUpdated || !camera.frustum.isValid) return false
        var backendFrameStarted = false
        try {
            // Stable in-place compaction preserves submission order and needs no scratch allocation.
            var visibleCount = 0
            for (source in 0 until commandCount) {
                if (bounded[source]) {
                    val offset = source * 3
                    val bounds = Aabb3f(
                        minBounds[offset], minBounds[offset + 1], minBounds[offset + 2],
                        maxBounds[offset], maxBounds[offset + 1], maxBounds[offset + 2]
                    )
                    if (!camera.frustum.intersects(bounds)) continue
                }
                if (visibleCount != source) {
                    meshHandles[visibleCount] = meshHandles[source]
                    materialHandles[visibleCount] = materialHandles[source]
                    matrices.copyInto(matrices, visibleCount * 16, source * 16, source * 16 + 16)
                }
                visibleCount++
            }
            commandCount = visibleCount
            backend.beginFrame(0f, 0f, 0f, 1f, 1f)
            backendFrameStarted = true
            var start = 0
            while (start < commandCount) {
                val mesh = meshHandles[start]
                val material = materialHandles[start]
                var end = start + 1
                while (end < commandCount && meshHandles[end] == mesh &&
                    materialHandles[end] == material) end++
                backend.drawBatch(mesh, material, matrices, start * 16, end - start, camera)
                start = end
            }
            return true
        } finally {
            try {
                if (backendFrameStarted) backend.endFrame()
            } finally {
                frameOpen = false
                commandCount = 0
            }
        }
    }

    fun abortFrame() {
        commandCount = 0
        frameOpen = false
    }
}
