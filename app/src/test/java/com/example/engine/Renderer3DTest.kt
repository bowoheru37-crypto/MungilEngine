package com.example.engine

import org.junit.Assert.*
import org.junit.Test

class Renderer3DTest {
    private class FakeBackend : RenderBackend3D {
        override val capabilities = RendererCapabilities3D("test", 4096, 16, true, true, true)
        var begins = 0
        var ends = 0
        val batches = ArrayList<Triple<Int, Int, Int>>()
        override fun beginFrame(clearR: Float, clearG: Float, clearB: Float, clearA: Float, clearDepth: Float) { begins++ }
        override fun drawBatch(meshHandle: Int, materialHandle: Int, modelMatrices: FloatArray, matrixOffset: Int, instanceCount: Int, camera: Camera3D) {
            batches.add(Triple(meshHandle, materialHandle, instanceCount))
            assertTrue(matrixOffset >= 0)
            assertTrue(modelMatrices[matrixOffset].isFinite())
        }
        override fun endFrame() { ends++ }
    }

    @Test fun cameraBuildsFiniteViewProjectionAndFrustum() {
        val camera = Camera3D()
        assertTrue(camera.update(16f / 9f))
        assertTrue(camera.viewProjectionMatrix.isFinite())
        assertTrue(camera.frustum.isValid)
        assertTrue(camera.frustum.intersects(Aabb3f(-1f, -1f, -1f, 1f, 1f, 1f)))
        assertFalse(camera.update(0f))
        assertFalse(camera.isUpdated)
        assertFalse(camera.frustum.isValid)
    }

    @Test fun cullsOutsideBoundsAndKeepsInsideAndUnboundedCommands() {
        val backend = FakeBackend()
        val renderer = Renderer3D(backend, 4)
        val model = Mat4f()
        val camera = Camera3D()
        assertTrue(camera.update(1f))
        assertTrue(renderer.beginFrame())
        assertTrue(renderer.submit(1, 2, model, Aabb3f(-1f, -1f, -1f, 1f, 1f, 1f)))
        assertTrue(renderer.submit(1, 2, model, Aabb3f(100f, 100f, 100f, 101f, 101f, 101f)))
        assertTrue(renderer.submit(3, 2, model))
        assertTrue(renderer.render(camera))
        assertEquals(listOf(Triple(1, 2, 1), Triple(3, 2, 1)), backend.batches)
        assertEquals(1, backend.begins)
        assertEquals(1, backend.ends)
        assertEquals(0, renderer.queuedCommands)
    }

    @Test fun rejectsInvalidBoundsAndPreservesQueueLimits() {
        val renderer = Renderer3D(FakeBackend(), 1)
        assertTrue(renderer.beginFrame())
        assertFalse(renderer.submit(1, 1, Mat4f(), Aabb3f(1f, 0f, 0f, 0f, 1f, 1f)))
        assertTrue(renderer.submit(1, 1, Mat4f()))
        assertFalse(renderer.submit(2, 1, Mat4f()))
        renderer.abortFrame()
    }

    @Test fun coalescesAdjacentCompatibleCommands() {
        val backend = FakeBackend()
        val renderer = Renderer3D(backend, 4)
        val model = Mat4f()
        assertTrue(renderer.beginFrame())
        assertTrue(renderer.submit(1, 2, model))
        assertTrue(renderer.submit(1, 2, model))
        assertTrue(renderer.submit(3, 2, model))
        val camera = Camera3D()
        assertTrue(camera.update(1f))
        assertTrue(renderer.render(camera))
        assertEquals(listOf(Triple(1, 2, 2), Triple(3, 2, 1)), backend.batches)
        assertEquals(1, backend.begins)
        assertEquals(1, backend.ends)
        assertEquals(0, renderer.queuedCommands)
    }

    @Test fun rejectsInvalidHandlesOverflowAndSubmissionOutsideFrame() {
        val renderer = Renderer3D(FakeBackend(), 1)
        assertFalse(renderer.submit(1, 1, Mat4f()))
        assertTrue(renderer.beginFrame())
        assertFalse(renderer.submit(0, 1, Mat4f()))
        assertTrue(renderer.submit(1, 1, Mat4f()))
        assertFalse(renderer.submit(2, 1, Mat4f()))
        renderer.abortFrame()
        assertFalse(renderer.render(Camera3D()))
        assertTrue(renderer.beginFrame())
        assertFalse(renderer.render(Camera3D()))
        renderer.abortFrame()
    }

    @Test fun rejectsDegenerateCameraDirectionAndUp() {
        assertFalse(Camera3D(position = Vec3f(), target = Vec3f()).update(1f))
        val parallelUp = Camera3D(position = Vec3f(0f, 0f, 5f), target = Vec3f(), up = Vec3f(0f, 0f, 1f))
        assertFalse(parallelUp.update(1f))
    }
}
