package com.example.engine

/**
 * Scene adapter receives the current context-owned services. It must retain CPU
 * asset sources separately and recreate all GPU handles in onContextCreated.
 */
interface Gles3SceneFrameRenderer {
    fun onContextCreated(backend: Gles3RenderBackend, textures: Gles3TextureStore)
    fun onSurfaceResized(width: Int, height: Int)
    fun onDrawFrame()
    /** Drop stale GPU handles only; do not issue GLES calls from this callback. */
    fun onContextLost()
}

/**
 * Connects GLSurfaceView callbacks to concrete backend/resource lifetimes.
 * All callbacks execute on the GLSurfaceView GL thread.
 */
class Gles3RuntimeDriver(
    private val scene: Gles3SceneFrameRenderer,
    private val maxTextureBytes: Long = 32L * 1024L * 1024L
) : Gles3FrameDriver {
    private var backend: Gles3RenderBackend? = null
    private var textures: Gles3TextureStore? = null
    private var contextGeneration = 0

    override fun onContextCreated() {
        // EGL may destroy a context without a preceding Activity pause callback.
        // In that case the old GL names are already invalid: discard references,
        // notify the scene, and never try to delete them in the new context.
        if (backend != null || textures != null) {
            try {
                scene.onContextLost()
            } finally {
                backend = null
                textures = null
            }
        }

        val nextBackend = Gles3RenderBackend()
        val nextTextures = try {
            Gles3TextureStore(maxGpuBytes = maxTextureBytes)
        } catch (failure: Exception) {
            closePreservingFailure(nextBackend, failure)
            throw failure
        }

        try {
            scene.onContextCreated(nextBackend, nextTextures)
            backend = nextBackend
            textures = nextTextures
            contextGeneration = if (contextGeneration == Int.MAX_VALUE) 1 else contextGeneration + 1
        } catch (failure: Exception) {
            // A scene may have acquired some of its own GPU handles before
            // failing. Drop its CPU-side handle references while this context
            // is still current, then release the runtime-owned stores.
            try {
                scene.onContextLost()
            } catch (cleanupFailure: Exception) {
                failure.addSuppressed(cleanupFailure)
            }
            try {
                nextTextures.close()
            } catch (cleanupFailure: Exception) {
                failure.addSuppressed(cleanupFailure)
            }
            closePreservingFailure(nextBackend, failure)
            throw failure
        }
    }

    override fun onSurfaceResized(width: Int, height: Int) {
        require(width > 0 && height > 0)
        val activeBackend = backend ?: return
        activeBackend.resize(width, height)
        scene.onSurfaceResized(width, height)
    }

    override fun onDrawFrame() {
        check(backend != null && textures != null) { "GLES runtime has no active context." }
        scene.onDrawFrame()
    }

    override fun onContextLost() {
        val activeBackend = backend
        val activeTextures = textures
        backend = null
        textures = null
        try {
            scene.onContextLost()
        } finally {
            try { activeTextures?.close() } finally { activeBackend?.close() }
        }
    }

    val currentContextGeneration: Int get() = contextGeneration

    private fun closePreservingFailure(resource: AutoCloseable, failure: Exception) {
        try {
            resource.close()
        } catch (cleanupFailure: Exception) {
            failure.addSuppressed(cleanupFailure)
        }
    }
}
