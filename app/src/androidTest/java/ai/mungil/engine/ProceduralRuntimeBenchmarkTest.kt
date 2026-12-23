package ai.mungil.engine

import android.opengl.GLES30
import android.os.Debug
import android.os.SystemClock
import android.util.Log
import org.json.JSONObject
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.Arrays
import javax.microedition.khronos.egl.EGL10
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.egl.EGLContext
import javax.microedition.khronos.egl.EGLDisplay
import javax.microedition.khronos.egl.EGLSurface

/** Reproducible GLES3 microbenchmark; run on physical API-21+ hardware for device evidence. */
@RunWith(AndroidJUnit4::class)
class ProceduralRuntimeBenchmarkTest {
    @Test
    fun recordsFramePacingMemoryAndAssetBudgetOnCurrentDevice() {
        val egl = EGLContext.getEGL() as EGL10
        val display = egl.eglGetDisplay(EGL10.EGL_DEFAULT_DISPLAY)
        assertTrue("EGL display unavailable", display != EGL10.EGL_NO_DISPLAY)
        val version = IntArray(2)
        assertTrue("EGL initialization failed", egl.eglInitialize(display, version))
        var context: EGLContext? = null
        var surface: EGLSurface? = null
        try {
            val attributes = intArrayOf(
                EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT_KHR,
                EGL10.EGL_SURFACE_TYPE, EGL10.EGL_PBUFFER_BIT,
                EGL10.EGL_RED_SIZE, 8, EGL10.EGL_GREEN_SIZE, 8,
                EGL10.EGL_BLUE_SIZE, 8, EGL10.EGL_ALPHA_SIZE, 8,
                EGL10.EGL_NONE
            )
            val configs = arrayOfNulls<EGLConfig>(1)
            val count = IntArray(1)
            assertTrue("EGL config selection failed", egl.eglChooseConfig(display, attributes, configs, 1, count))
            assertTrue("No GLES3 config", count[0] > 0)
            val config = configs[0] ?: throw AssertionError("Missing EGL config")
            context = egl.eglCreateContext(display, config, EGL10.EGL_NO_CONTEXT,
                intArrayOf(EGL_CONTEXT_CLIENT_VERSION, 3, EGL10.EGL_NONE))
            assertTrue("GLES3 context creation failed", context != EGL10.EGL_NO_CONTEXT)
            surface = egl.eglCreatePbufferSurface(display, config,
                intArrayOf(EGL_WIDTH, 320, EGL_HEIGHT, 180, EGL10.EGL_NONE))
            assertTrue("Pbuffer creation failed", surface != EGL10.EGL_NO_SURFACE)
            assertTrue("eglMakeCurrent failed", egl.eglMakeCurrent(display, surface, surface, context))

            val world = GameSimulation.createLevelWorld(1)
            val snapshots = Gles3FrameSnapshotBuffer()
            val publisher = Gles3GameWorldSnapshotPublisher(snapshots)
            val scene = Gles3SnapshotSceneRenderer(snapshots, world.def.worldWidth, world.def.worldHeight)
            val driver = Gles3RuntimeDriver(scene)
            driver.onContextCreated()
            driver.onSurfaceResized(320, 180)
            assertTrue("Initial gameplay snapshot rejected", publisher.publish(world, 1L))

            val runtime = Runtime.getRuntime()
            val heapBefore = runtime.totalMemory() - runtime.freeMemory()
            val nativeBefore = Debug.getNativeHeapAllocatedSize()
            val pssBefore = Debug.MemoryInfo().also { Debug.getMemoryInfo(it) }.totalPss
            repeat(WARMUP_FRAMES) {
                driver.onDrawFrame()
                GLES30.glFinish()
            }
            val timings = LongArray(MEASURED_FRAMES)
            repeat(MEASURED_FRAMES) { index ->
                val start = SystemClock.elapsedRealtimeNanos()
                driver.onDrawFrame()
                GLES30.glFinish()
                timings[index] = SystemClock.elapsedRealtimeNanos() - start
            }
            Arrays.sort(timings)
            val p50 = timings[(timings.size * 50 / 100).coerceAtMost(timings.lastIndex)] / 1_000_000.0
            val p95 = timings[(timings.size * 95 / 100).coerceAtMost(timings.lastIndex)] / 1_000_000.0
            val p99 = timings[(timings.size * 99 / 100).coerceAtMost(timings.lastIndex)] / 1_000_000.0
            val heapAfter = runtime.totalMemory() - runtime.freeMemory()
            val nativeAfter = Debug.getNativeHeapAllocatedSize()
            val pssAfter = Debug.MemoryInfo().also { Debug.getMemoryInfo(it) }.totalPss
            val glError = GLES30.glGetError()
            val renderer = GLES30.glGetString(GLES30.GL_RENDERER) ?: "unknown"
            val glVersion = GLES30.glGetString(GLES30.GL_VERSION) ?: "unknown"
            val report = JSONObject()
                .put("device", "${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}")
                .put("sdk", android.os.Build.VERSION.SDK_INT)
                .put("glRenderer", renderer)
                .put("glVersion", glVersion)
                .put("frames", MEASURED_FRAMES)
                .put("p50Ms", p50)
                .put("p95Ms", p95)
                .put("p99Ms", p99)
                .put("target60FpsP95", p95 <= 16.67)
                .put("javaHeapDeltaBytes", heapAfter - heapBefore)
                .put("nativeHeapDeltaBytes", nativeAfter - nativeBefore)
                .put("pssBeforeKb", pssBefore)
                .put("pssAfterKb", pssAfter)
                .put("spriteBudgetBytes", 524288)
                .put("singleArtifactBudgetBytes", 33554432)
                .put("glError", glError)
            Log.i(TAG, report.toString())
            assertTrue("GLES runtime emitted an error 0x${glError.toString(16)}", glError == GLES30.GL_NO_ERROR)
            assertTrue("Frame timing sample is invalid", timings.all { it > 0L })
            driver.onContextLost()
        } finally {
            egl.eglMakeCurrent(display, EGL10.EGL_NO_SURFACE, EGL10.EGL_NO_SURFACE, EGL10.EGL_NO_CONTEXT)
            if (surface != null && surface != EGL10.EGL_NO_SURFACE) egl.eglDestroySurface(display, surface)
            if (context != null && context != EGL10.EGL_NO_CONTEXT) egl.eglDestroyContext(display, context)
            egl.eglTerminate(display)
        }
    }

    companion object {
        private const val TAG = "MungilRuntimeBench"
        private const val WARMUP_FRAMES = 30
        private const val MEASURED_FRAMES = 180
        private const val EGL_RENDERABLE_TYPE = 0x3040
        private const val EGL_OPENGL_ES3_BIT_KHR = 0x0040
        private const val EGL_CONTEXT_CLIENT_VERSION = 0x3098
        private const val EGL_WIDTH = 0x3057
        private const val EGL_HEIGHT = 0x3056
    }

    @Test
    fun recordsActualSurfaceFrameIntervalsAndProcessMemory() {
        val frameIntervals = LongArray(180)
        val frames = java.util.concurrent.CountDownLatch(frameIntervals.size)
        val frameIndex = java.util.concurrent.atomic.AtomicInteger(0)
        val lastFrameNs = java.util.concurrent.atomic.AtomicLong(0L)
        val glError = java.util.concurrent.atomic.AtomicInteger(GLES30.GL_NO_ERROR)
        val rendererName = java.util.concurrent.atomic.AtomicReference("unknown")
        val runtime = Runtime.getRuntime()
        val heapBefore = runtime.totalMemory() - runtime.freeMemory()
        val nativeBefore = Debug.getNativeHeapAllocatedSize()
        val pssBefore = Debug.MemoryInfo().also { Debug.getMemoryInfo(it) }.totalPss

        val world = GameSimulation.createLevelWorld(1)
        val snapshots = Gles3FrameSnapshotBuffer()
        val publisher = Gles3GameWorldSnapshotPublisher(snapshots)
        assertTrue("Initial gameplay snapshot rejected", publisher.publish(world, 1L))
        val gameplayScene = Gles3SnapshotSceneRenderer(snapshots, world.def.worldWidth, world.def.worldHeight)
        val scene = object : Gles3SceneFrameRenderer {
            override fun onContextCreated(backend: Gles3RenderBackend, textures: Gles3TextureStore) {
                rendererName.set(GLES30.glGetString(GLES30.GL_RENDERER) ?: "unknown")
                gameplayScene.onContextCreated(backend, textures)
            }

            override fun onSurfaceResized(width: Int, height: Int) = gameplayScene.onSurfaceResized(width, height)

            override fun onDrawFrame() {
                gameplayScene.onDrawFrame()
                val now = SystemClock.elapsedRealtimeNanos()
                val index = frameIndex.getAndIncrement()
                if (index > 0 && index <= frameIntervals.size) {
                    frameIntervals[index - 1] = now - lastFrameNs.get()
                    frames.countDown()
                }
                lastFrameNs.set(now)
                val error = GLES30.glGetError()
                if (error != GLES30.GL_NO_ERROR) glError.compareAndSet(GLES30.GL_NO_ERROR, error)
            }

            override fun onContextLost() = gameplayScene.onContextLost()
        }
        val driver = Gles3RuntimeDriver(scene)
        val scenario = androidx.test.core.app.ActivityScenario.launch(com.example.MainActivity::class.java)
        lateinit var surface: Gles3SurfaceView
        try {
            scenario.onActivity { activity ->
                val root = android.widget.FrameLayout(activity)
                activity.setContentView(root)
                surface = Gles3SurfaceView(activity, driver)
                root.addView(surface, android.widget.FrameLayout.LayoutParams(
                    android.widget.FrameLayout.LayoutParams.MATCH_PARENT,
                    android.widget.FrameLayout.LayoutParams.MATCH_PARENT
                ))
                surface.onResume()
            }
            assertTrue("Timed out waiting for real SurfaceView frames", frames.await(30, java.util.concurrent.TimeUnit.SECONDS))
            scenario.onActivity { surface.onPause() }
            val sorted = frameIntervals.copyOf().also { java.util.Arrays.sort(it) }
            val p50 = sorted[89] / 1_000_000.0
            val p95 = sorted[170] / 1_000_000.0
            val p99 = sorted[178] / 1_000_000.0
            val heapAfter = runtime.totalMemory() - runtime.freeMemory()
            val nativeAfter = Debug.getNativeHeapAllocatedSize()
            val pssAfter = Debug.MemoryInfo().also { Debug.getMemoryInfo(it) }.totalPss
            val report = JSONObject()
                .put("device", "${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}")
                .put("sdk", android.os.Build.VERSION.SDK_INT)
                .put("renderer", rendererName.get())
                .put("measuredIntervals", frameIntervals.size)
                .put("p50FrameIntervalMs", p50)
                .put("p95FrameIntervalMs", p95)
                .put("p99FrameIntervalMs", p99)
                .put("meets60FpsP95", p95 <= 16.67)
                .put("javaHeapDeltaBytes", heapAfter - heapBefore)
                .put("nativeHeapDeltaBytes", nativeAfter - nativeBefore)
                .put("pssBeforeKb", pssBefore)
                .put("pssAfterKb", pssAfter)
                .put("fixtureSpriteBudgetBytes", 524288)
                .put("fixtureGlbBudgetBytes", 2097152)
                .put("glError", glError.get())
            Log.i("MungilRuntimeBench", report.toString())
            assertTrue("SurfaceView GLES error 0x${glError.get().toString(16)}", glError.get() == GLES30.GL_NO_ERROR)
            assertTrue("Frame intervals must be positive", frameIntervals.all { it > 0L })
        } finally {
            scenario.close()
        }
    }
}
