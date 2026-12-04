package com.example.engine

import android.content.Context
import android.opengl.GLSurfaceView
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
    private val driver: Gles3FrameDriver
) : GLSurfaceView(context) {
    private var contextActive = false
    private var surfaceWidth = 0
    private var surfaceHeight = 0

    init {
        setEGLContextClientVersion(3)
        preserveEGLContextOnPause = false
        setRenderer(object : Renderer {
            override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
                contextActive = true
                driver.onContextCreated()
                if (surfaceWidth > 0 && surfaceHeight > 0) {
                    driver.onSurfaceResized(surfaceWidth, surfaceHeight)
                }
            }

            override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
                surfaceWidth = width.coerceAtLeast(1)
                surfaceHeight = height.coerceAtLeast(1)
                driver.onSurfaceResized(surfaceWidth, surfaceHeight)
            }

            override fun onDrawFrame(gl: GL10?) {
                if (contextActive) driver.onDrawFrame()
            }
        })
        renderMode = RENDERMODE_CONTINUOUSLY
    }

    override fun onPause() {
        // Queue this callback before GLSurfaceView pauses its GL thread.
        if (contextActive) {
            queueEvent {
                if (contextActive) {
                    driver.onContextLost()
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
