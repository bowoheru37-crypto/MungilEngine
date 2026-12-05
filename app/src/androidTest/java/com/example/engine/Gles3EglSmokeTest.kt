package com.example.engine

import android.opengl.GLES30
import ai.mungil.engine.GameSimulation
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import javax.microedition.khronos.egl.EGL10
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.egl.EGLContext
import javax.microedition.khronos.egl.EGLDisplay
import javax.microedition.khronos.egl.EGLSurface

@RunWith(AndroidJUnit4::class)
class Gles3EglSmokeTest {
    @Test
    fun createsEs3PbufferContextAndExecutesGlQuery() {
        val egl = EGLContext.getEGL() as EGL10
        val display: EGLDisplay = egl.eglGetDisplay(EGL10.EGL_DEFAULT_DISPLAY)
        assertTrue("EGL display unavailable", display != EGL10.EGL_NO_DISPLAY)

        val version = IntArray(2)
        assertTrue("EGL initialization failed", egl.eglInitialize(display, version))

        var context: EGLContext? = null
        var surface: EGLSurface? = null
        try {
            val configAttributes = intArrayOf(
                EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT_KHR,
                EGL10.EGL_SURFACE_TYPE, EGL10.EGL_PBUFFER_BIT,
                EGL10.EGL_RED_SIZE, 8,
                EGL10.EGL_GREEN_SIZE, 8,
                EGL10.EGL_BLUE_SIZE, 8,
                EGL10.EGL_ALPHA_SIZE, 8,
                EGL10.EGL_NONE
            )
            val configs = arrayOfNulls<EGLConfig>(1)
            val count = IntArray(1)
            assertTrue("EGL config selection failed", egl.eglChooseConfig(display, configAttributes, configs, 1, count))
            assertTrue("No GLES3 EGL config", count[0] > 0)
            val config = configs[0] ?: throw AssertionError("EGL returned an empty config")

            context = egl.eglCreateContext(
                display,
                config,
                EGL10.EGL_NO_CONTEXT,
                intArrayOf(EGL_CONTEXT_CLIENT_VERSION, 3, EGL10.EGL_NONE)
            )
            assertNotNull("GLES3 context creation failed", context)
            assertTrue("EGL returned NO_CONTEXT", context != EGL10.EGL_NO_CONTEXT)

            surface = egl.eglCreatePbufferSurface(
                display,
                config,
                intArrayOf(EGL_WIDTH, 1, EGL_HEIGHT, 1, EGL10.EGL_NONE)
            )
            assertNotNull("EGL pbuffer creation failed", surface)
            assertTrue("EGL pbuffer is NO_SURFACE", surface != EGL10.EGL_NO_SURFACE)
            assertTrue("eglMakeCurrent failed", egl.eglMakeCurrent(display, surface, surface, context))

            val glVersion = GLES30.glGetString(GLES30.GL_VERSION)
            assertNotNull("GLES version query returned null", glVersion)
            assertTrue("Context is not OpenGL ES 3: $glVersion", glVersion!!.contains("OpenGL ES 3"))

            // Exercise the actual MUNGIL GLES backend, scene upload and indexed draw path.
            val world = GameSimulation.createLevelWorld(1)
            val snapshots = Gles3FrameSnapshotBuffer()
            val publisher = Gles3GameWorldSnapshotPublisher(snapshots)
            val scene = Gles3SnapshotSceneRenderer(
                snapshots,
                world.def.worldWidth,
                world.def.worldHeight
            )
            val driver = Gles3RuntimeDriver(scene)
            driver.onContextCreated()
            driver.onSurfaceResized(256, 256)
            assertTrue("Gameplay snapshot was rejected", publisher.publish(world, 1L))
            driver.onDrawFrame()
            val glError = GLES30.glGetError()
            assertTrue("MUNGIL GLES backend reported GL error 0x${glError.toString(16)}",
                glError == GLES30.GL_NO_ERROR)
            driver.onContextLost()

            // A scene can fail after partially acquiring context-owned state.
            // The runtime must notify it before releasing backend resources.
            var failedSceneCleanupCount = 0
            val failingScene = object : Gles3SceneFrameRenderer {
                override fun onContextCreated(
                    backend: Gles3RenderBackend,
                    textures: Gles3TextureStore
                ) {
                    error("Synthetic scene initialization failure.")
                }

                override fun onSurfaceResized(width: Int, height: Int) = Unit
                override fun onDrawFrame() = Unit
                override fun onContextLost() {
                    failedSceneCleanupCount++
                }
            }
            val failingDriver = Gles3RuntimeDriver(failingScene)
            var initializationFailed = false
            try {
                failingDriver.onContextCreated()
            } catch (_: IllegalStateException) {
                initializationFailed = true
            }
            assertTrue("Synthetic scene failure was not propagated", initializationFailed)
            assertTrue(
                "Partially initialized scene was not notified of context loss",
                failedSceneCleanupCount == 1
            )
        } finally {
            egl.eglMakeCurrent(display, EGL10.EGL_NO_SURFACE, EGL10.EGL_NO_SURFACE, EGL10.EGL_NO_CONTEXT)
            if (surface != null && surface != EGL10.EGL_NO_SURFACE) egl.eglDestroySurface(display, surface)
            if (context != null && context != EGL10.EGL_NO_CONTEXT) egl.eglDestroyContext(display, context)
            egl.eglTerminate(display)
        }
    }

    companion object {
        private const val EGL_RENDERABLE_TYPE = 0x3040
        private const val EGL_OPENGL_ES3_BIT_KHR = 0x0040
        private const val EGL_CONTEXT_CLIENT_VERSION = 0x3098
        private const val EGL_WIDTH = 0x3057
        private const val EGL_HEIGHT = 0x3056
    }
}
