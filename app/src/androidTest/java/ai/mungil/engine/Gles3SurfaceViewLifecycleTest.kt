package ai.mungil.engine

import android.widget.FrameLayout
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.MainActivity
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference

@RunWith(AndroidJUnit4::class)
class Gles3SurfaceViewLifecycleTest {
    @Test
    fun surfaceCreatesDrawsAndRecreatesItsGlesContextAfterPause() {
        val firstContext = CountDownLatch(1)
        val secondContext = CountDownLatch(1)
        val firstFrame = CountDownLatch(1)
        val secondFrame = CountDownLatch(1)
        val firstContextLost = CountDownLatch(1)
        val secondContextLost = CountDownLatch(1)
        val createdCount = AtomicInteger()
        val drawnCount = AtomicInteger()
        val lostCount = AtomicInteger()
        val failure = AtomicReference<Throwable?>(null)

        val scene = object : Gles3SceneFrameRenderer {
            override fun onContextCreated(backend: Gles3RenderBackend, textures: Gles3TextureStore) {
                when (createdCount.incrementAndGet()) {
                    1 -> firstContext.countDown()
                    2 -> secondContext.countDown()
                }
            }

            override fun onSurfaceResized(width: Int, height: Int) = Unit

            override fun onDrawFrame() {
                when (drawnCount.incrementAndGet()) {
                    1 -> firstFrame.countDown()
                    2 -> secondFrame.countDown()
                }
            }

            override fun onContextLost() {
                when (lostCount.incrementAndGet()) {
                    1 -> firstContextLost.countDown()
                    2 -> secondContextLost.countDown()
                }
            }
        }
        val driver = Gles3RuntimeDriver(scene)
        val scenario = ActivityScenario.launch(MainActivity::class.java)
        lateinit var surface: Gles3SurfaceView

        try {
            scenario.onActivity { activity ->
                val root = FrameLayout(activity)
                activity.setContentView(root)
                surface = Gles3SurfaceView(activity, driver) { failure.compareAndSet(null, it) }
                root.addView(
                    surface,
                    FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                    )
                )
                surface.onResume()
            }

            assertTrue("Initial GLES3 context was not created", firstContext.await(20, TimeUnit.SECONDS))
            assertTrue("Initial GLES3 frame was not drawn", firstFrame.await(20, TimeUnit.SECONDS))
            assertTrue("Unexpected GLES3 surface failure: ${failure.get()}", failure.get() == null)
            assertTrue("Initial context generation is incorrect", driver.currentContextGeneration == 1)

            scenario.onActivity { surface.onPause() }
            assertTrue("Initial EGL context was not released", firstContextLost.await(15, TimeUnit.SECONDS))

            scenario.onActivity { surface.onResume() }
            assertTrue("GLES3 context was not recreated after resume", secondContext.await(20, TimeUnit.SECONDS))
            assertTrue("Frame was not drawn after context recreation", secondFrame.await(20, TimeUnit.SECONDS))
            assertTrue("Unexpected GLES3 surface failure after resume: ${failures.firstOrNull()}", failures.isEmpty())
            assertTrue("Context generation did not advance", driver.currentContextGeneration == 2)

            scenario.onActivity { surface.onPause() }
            assertTrue("Recreated EGL context was not released", secondContextLost.await(15, TimeUnit.SECONDS))
        } finally {
            scenario.close()
        }
    }
}
