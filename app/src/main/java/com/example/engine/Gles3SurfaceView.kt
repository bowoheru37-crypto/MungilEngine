package com.example.engine

import android.content.Context
import android.opengl.GLSurfaceView
import android.os.Handler
import android.os.Looper
import javax.microedition.khronos.egl.EGL10
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.egl.EGLContext
import javax.microedition.khronos.egl.EGLDisplay
import javax.microedition.khronos.opengles.GL10

/**
 * EGL/GLES3 lifecycle host. Driver callbacks execute on the GLSurfaceView GL thread.
 * A driver failure is reported once on the main thread so the UI can switch to Canvas.
 */
interface Gles3FrameDriver {
    fun onContextCreated()
    fun onSurfaceResized(width: Int, height: Int)
    fun onDrawFrame()
    fun onContextLost()
}

class Gles3SurfaceView(
    context: Context,
    private val driver: Gles3FrameDriver,
    private val onFailure: ((Throwable) -> Unit)? = null
) : GLSurfaceView(context) {
    @Volatile private var contextActive = false
    @Volatile private var failed = false
    private val mainHandler = Handler(Looper.getMainLooper())
    private var surfaceWidth = 0
    private var surfaceHeight = 0

    private fun reportFailureOnce(error: Throwable) {
        if (failed) return
        failed = true
        contextActive = false
        mainHandler.post { onFailure?.invoke(error) }
    }

    private fun failOnce(error: Throwable, cleanupCurrentContext: Boolean = true) {
        if (failed) return
        // EGL config selection and context creation run without a current GLES
        // context. Never issue GL deletes from those callbacks; the runtime will
        // discard stale names on the next successful context creation.
        if (cleanupCurrentContext && contextActive) {
            try {
                driver.onContextLost()
            } catch (_: Exception) {
                // Best-effort cleanup; the context may already be invalid.
            }
        }
        reportFailureOnce(error)
    }

    init {
        setEGLContextClientVersion(3)
        setEGLConfigChooser(object : EGLConfigChooser {
            override fun chooseConfig(egl: EGL10, display: EGLDisplay): EGLConfig {
                val attributes = intArrayOf(
                    EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT_KHR,
                    EGL10.EGL_SURFACE_TYPE, EGL10.EGL_WINDOW_BIT,
                    EGL10.EGL_RED_SIZE, 8,
                    EGL10.EGL_GREEN_SIZE, 8,
                    EGL10.EGL_BLUE_SIZE, 8,
                    EGL10.EGL_ALPHA_SIZE, 8,
                    EGL10.EGL_DEPTH_SIZE, 16,
                    EGL10.EGL_NONE
                )
                val configs = arrayOfNulls<EGLConfig>(1)
                val count = IntArray(1)
                if (!egl.eglChooseConfig(display, attributes, configs, 1, count) || count[0] == 0) {
                    val error = egl.eglGetError()
                    val failure = IllegalStateException("No EGL config supports GLES 3 (EGL error 0x${error.toString(16)}).")
                    failOnce(failure, cleanupCurrentContext = false)
                    throw failure
                }
                return configs[0] ?: run {
                    val failure = IllegalStateException("EGL returned an empty GLES 3 config.")
                    failOnce(failure, cleanupCurrentContext = false)
                    throw failure
                }
            }
        })
        setEGLContextFactory(object : EGLContextFactory {
            override fun createContext(
                egl: EGL10,
                display: EGLDisplay,
                config: EGLConfig
            ): EGLContext {
                val attributes = intArrayOf(EGL_CONTEXT_CLIENT_VERSION, 3, EGL10.EGL_NONE)
                val created = egl.eglCreateContext(display, config, EGL10.EGL_NO_CONTEXT, attributes)
                if (created == null || created == EGL10.EGL_NO_CONTEXT) {
                    val error = egl.eglGetError()
                    val failure = IllegalStateException("Unable to create GLES 3 context (EGL error 0x${error.toString(16)}).")
                    failOnce(failure, cleanupCurrentContext = false)
                    throw failure
                }
                return created
            }

            override fun destroyContext(egl: EGL10, display: EGLDisplay, context: EGLContext) {
                if (!egl.eglDestroyContext(display, context)) {
                    reportFailureOnce(IllegalStateException("Unable to destroy EGL context (error 0x${egl.eglGetError().toString(16)})."))
                }
            }
        })
        preserveEGLContextOnPause = false
        setRenderer(object : Renderer {
            override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
                if (failed) return
                try {
                    driver.onContextCreated()
                    contextActive = true
                    if (surfaceWidth > 0 && surfaceHeight > 0) {
                        driver.onSurfaceResized(surfaceWidth, surfaceHeight)
                    }
                } catch (failure: Exception) {
                    failOnce(failure)
                }
            }

            override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
                surfaceWidth = width.coerceAtLeast(1)
                surfaceHeight = height.coerceAtLeast(1)
                if (!contextActive || failed) return
                try {
                    driver.onSurfaceResized(surfaceWidth, surfaceHeight)
                } catch (failure: Exception) {
                    failOnce(failure)
                }
            }

            override fun onDrawFrame(gl: GL10?) {
                if (!contextActive || failed) return
                try {
                    driver.onDrawFrame()
                } catch (failure: Exception) {
                    failOnce(failure)
                }
            }
        })
        renderMode = RENDERMODE_CONTINUOUSLY
    }

    override fun onPause() {
        // Queue cleanup before GLSurfaceView pauses its GL thread.
        if (contextActive) {
            queueEvent {
                if (contextActive) {
                    try {
                        driver.onContextLost()
                    } catch (failure: Exception) {
                        failOnce(failure)
                    } finally {
                        contextActive = false
                    }
                }
            }
        }
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        // onSurfaceCreated is authoritative after EGL context recreation.
    }
    companion object {
        private const val EGL_CONTEXT_CLIENT_VERSION = 0x3098
        private const val EGL_RENDERABLE_TYPE = 0x3040
        private const val EGL_OPENGL_ES3_BIT_KHR = 0x0040
    }
}
