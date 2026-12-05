package com.example.engine

import android.content.Context
import android.opengl.GLSurfaceView
import android.os.Handler
import android.os.Looper
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

/**
 * EGL/GLES3 lifecycle host. All driver callbacks run on GLSurfaceView's GL thread.
 * The host owns no scene state; the supplied driver must recreate context-owned
 * resources in onContextCreated after every EGL context recreation.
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

    private fun failOnce(error: Throwable) {
        if (failed) return
        failed = true
        contextActive = false
        try { driver.onContextLost() } catch (_: Exception) { /* best-effort context cleanup */ }
        mainHandler.post { onFailure?.invoke(error) }
    }
    private var surfaceWidth = 0
    private var surfaceHeight = 0

    init {
        setEGLContextClientVersion(3)
        preserveEGLContextOnPause = false
        setRenderer(object : Renderer {
            override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
                if (failed) return
                try {
                    driver.onContextCreated()
                    contextActive = true
                    if (surfaceWidth > 0 && surfaceHeight > 0) {
                        if (!failed) try {
                    driver.onSurfaceResized(surfaceWidth, surfaceHeight)
                } catch (failure: Exception) {
                    failOnce(failure)
                }
                    }
                } catch (failure: Exception) {
                    failOnce(failure)
                }
            }

            override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
                surfaceWidth = width.coerceAtLeast(1)
                surfaceHeight = height.coerceAtLeast(1)
                driver.onSurfaceResized(surfaceWidth, surfaceHeight)
            }

            override fun onDrawFrame(gl: GL10?) {
                if (contextActive && !failed) try {
                    driver.onDrawFrame()
                } catch (failure: Exception) {
                    failOnce(failure)
                }
            }
        })
        renderMode = RENDERMODE_CONTINUOUSLY
    }

    override fun onPause() {
        // Queue this callback before GLSurfaceView pauses its GL thread.
        if (contextActive) {
            queueEvent {
                if (contextActive) {
                    try { driver.onContextLost() } catch (failure: Exception) { failOnce(failure) }
                    contextActive = false
                }
            }
        }
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        // EGL may preserve or recreate the context; onSurfaceCreated is the
        // authoritative recreation callback and always reinitializes the driver.
    }
}
