package com.example.engine

/**
 * GLES consumer for snapshots produced by Gles3GameWorldSnapshotPublisher.
 *
 * This adapter deliberately renders the bounded primitive subset only. It does
 * not access GameWorld, Compose state, or Android Views from the GL thread.
 * The host may keep Compose Canvas as a fallback until visual parity is approved.
 */
class Gles3SnapshotSceneRenderer(
    private val snapshots: Gles3FrameSnapshotBuffer,
    private val worldWidth: Float,
    private val worldHeight: Float
) : Gles3SceneFrameRenderer {
    private val frame = Gles3FrameSnapshot(snapshots.capacity)
    private val camera = Camera3D()
    private val model = Mat4f()
    private val position = Vec3f()
    private val rotation = Quaternionf()
    private val scale = Vec3f(1f, 1f, 1f)
    private val palette = PALETTE
    private val materialHandles = IntArray(palette.size)
    private var backend: Gles3RenderBackend? = null
    private var renderer: Renderer3D? = null
    private var quadHandle = 0
    private var ellipseHandle = 0
    private var viewportWidth = 1
    private var viewportHeight = 1
    private var hasFrame = false

    init {
        require(worldWidth.isFinite() && worldWidth > 0f)
        require(worldHeight.isFinite() && worldHeight > 0f)
    }

    override fun onContextCreated(backend: Gles3RenderBackend, textures: Gles3TextureStore) {
        check(this.backend == null) { "Snapshot scene already owns a GLES context." }
        val quad = backend.uploadPositionMesh(
            floatArrayOf(
                -0.5f, -0.5f, 0f,
                 0.5f, -0.5f, 0f,
                 0.5f,  0.5f, 0f,
                -0.5f,  0.5f, 0f
            ),
            shortArrayOf(0, 1, 2, 0, 2, 3)
        ) ?: error("Unable to upload snapshot quad mesh.")

        val ellipseVertices = FloatArray(39)
        for (i in 0 until 12) {
            val angle = (i.toFloat() / 12f) * (2f * Math.PI.toFloat())
            val offset = (i + 1) * 3
            ellipseVertices[offset] = kotlin.math.cos(angle) * 0.5f
            ellipseVertices[offset + 1] = kotlin.math.sin(angle) * 0.5f
            ellipseVertices[offset + 2] = 0f
        }
        val ellipseIndices = ShortArray(36)
        for (i in 0 until 12) {
            val offset = i * 3
            ellipseIndices[offset] = 0
            ellipseIndices[offset + 1] = (i + 1).toShort()
            ellipseIndices[offset + 2] = ((i + 1) % 12 + 1).toShort()
        }
        val ellipse = backend.uploadPositionMesh(ellipseVertices, ellipseIndices)
            ?: run {
                backend.releaseMesh(quad)
                error("Unable to upload snapshot ellipse mesh.")
            }

        var created = 0
        try {
            for (i in palette.indices) {
                val color = palette[i]
                materialHandles[i] = backend.createFlatMaterial(color[0], color[1], color[2], 1f)
                    ?: error("Unable to allocate snapshot material $i.")
                created++
            }
            this.backend = backend
            quadHandle = quad
            ellipseHandle = ellipse
            renderer = Renderer3D(backend, snapshots.capacity)
        } catch (failure: Exception) {
            for (i in 0 until created) {
                backend.releaseMaterial(materialHandles[i])
                materialHandles[i] = 0
            }
            backend.releaseMesh(ellipse)
            backend.releaseMesh(quad)
            throw failure
        }
    }

    override fun onSurfaceResized(width: Int, height: Int) {
        require(width > 0 && height > 0)
        viewportWidth = width
        viewportHeight = height
        // Gles3RuntimeDriver owns the GLES viewport resize. This adapter only
        // updates projection dimensions, avoiding a duplicate glViewport call.
    }

    override fun onDrawFrame() {
        val activeRenderer = renderer ?: return
        if (snapshots.consumeInto(frame)) hasFrame = true
        if (!hasFrame) return

        val aspect = viewportWidth.toFloat() / viewportHeight.toFloat()
        val visibleHeight = maxOf(worldHeight, worldWidth / aspect) * 1.05f
        val distance = visibleHeight / (2f * kotlin.math.tan(camera.verticalFovRadians * 0.5f))
        camera.position.set(worldWidth * 0.5f, worldHeight * 0.5f, distance)
        camera.target.set(worldWidth * 0.5f, worldHeight * 0.5f, 0f)
        camera.up.set(0f, 1f, 0f)
        camera.farPlane = maxOf(10_000f, distance * 4f)
        if (!camera.update(aspect)) return
        if (!activeRenderer.beginFrame()) return

        try {
            for (i in 0 until frame.entityCount) {
                val p = i * 3
                val c = i * 4
                val material = findMaterial(frame.colors[c], frame.colors[c + 1], frame.colors[c + 2])
                if (material < 0) continue
                position.set(frame.positions[p], worldHeight - frame.positions[p + 1], frame.positions[p + 2])
                scale.set(frame.scales[p], frame.scales[p + 1], frame.scales[p + 2])
                if (!Mat4f.fromTransform(model, position, rotation, scale)) continue
                val mesh = if (frame.kinds[i] == Gles3FrameSnapshotBuffer.KIND_ELLIPSE) {
                    ellipseHandle
                } else {
                    quadHandle
                }
                activeRenderer.submit(mesh, materialHandles[material], model)
            }
            activeRenderer.render(camera)
        } catch (failure: Exception) {
            activeRenderer.abortFrame()
            throw failure
        }
    }

    /** Called before the driver destroys the old context; no GLES calls are made here. */
    override fun onContextLost() {
        backend = null
        renderer = null
        quadHandle = 0
        ellipseHandle = 0
        materialHandles.fill(0)
    }

    private fun findMaterial(r: Float, g: Float, b: Float): Int {
        for (i in palette.indices) {
            val color = palette[i]
            if (kotlin.math.abs(color[0] - r) <= COLOR_EPSILON &&
                kotlin.math.abs(color[1] - g) <= COLOR_EPSILON &&
                kotlin.math.abs(color[2] - b) <= COLOR_EPSILON) return i
        }
        return -1
    }

    companion object {
        private const val COLOR_EPSILON = 0.0001f

        // Kept in sync with the semantic colors emitted by the snapshot publisher.
        private val PALETTE = arrayOf(
            floatArrayOf(0.18f, 0.24f, 0.20f), // ground
            floatArrayOf(0.36f, 0.43f, 0.32f), // platform
            floatArrayOf(0.35f, 0.72f, 0.95f), // gate
            floatArrayOf(0.20f, 0.78f, 0.95f), // player
            floatArrayOf(0.88f, 0.35f, 0.42f), // enemy
            floatArrayOf(0.86f, 0.18f, 0.28f), // boss
            floatArrayOf(0.22f, 0.74f, 0.98f), // shard
            floatArrayOf(0.98f, 0.72f, 0.16f), // coin
            floatArrayOf(0.20f, 0.86f, 0.40f), // active switch
            floatArrayOf(0.48f, 0.52f, 0.40f), // inactive switch
            floatArrayOf(0.42f, 0.36f, 0.30f), // obstacle
            floatArrayOf(0.25f, 0.78f, 0.30f), // friendly projectile
            floatArrayOf(0.95f, 0.78f, 0.30f), // hostile projectile
            floatArrayOf(0.20f, 0.82f, 0.55f), // rhythm note
            floatArrayOf(0.70f, 0.52f, 0.92f)  // turret
        )
    }
}
