package ai.mungil.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SceneGraph3DTest {
    @Test
    fun addsNodesAndPropagatesParentTranslationAndScale() {
        val graph = SceneGraph3D(8)
        assertTrue(graph.addNode("root", "Root", local = Transform3D(
            position = Vec3f(10f, 0f, 0f),
            scale = Vec3f(2f, 2f, 2f)
        )))
        assertTrue(graph.addNode("child", "Child", "root", Transform3D(
            position = Vec3f(1f, 2f, 3f)
        )))
        assertTrue(graph.updateWorldTransforms())
        val world = Vec3f()
        assertTrue(graph.copyWorldPosition("child", world))
        assertEquals(12f, world.x, 1e-5f)
        assertEquals(4f, world.y, 1e-5f)
        assertEquals(6f, world.z, 1e-5f)
    }

    @Test
    fun rejectsDuplicateInvalidAndMissingParentNodes() {
        val graph = SceneGraph3D(2)
        assertFalse(graph.addNode("bad id", "Bad"))
        assertFalse(graph.addNode("child", "Child", "missing"))
        assertTrue(graph.addNode("root", "Root"))
        assertFalse(graph.addNode("root", "Duplicate"))
        assertEquals(1, graph.nodeCount)
    }

    @Test
    fun rejectsReparentingThatWouldCreateCycle() {
        val graph = SceneGraph3D()
        assertTrue(graph.addNode("a", "A"))
        assertTrue(graph.addNode("b", "B", "a"))
        assertTrue(graph.addNode("c", "C", "b"))
        assertFalse(graph.setParent("a", "c"))
        assertFalse(graph.setParent("b", "b"))
        assertEquals("a", graph.parentIdOf("b"))
    }

    @Test
    fun reparentAndDetachUpdatesChildLinks() {
        val graph = SceneGraph3D()
        assertTrue(graph.addNode("a", "A"))
        assertTrue(graph.addNode("b", "B"))
        assertTrue(graph.addNode("child", "Child", "a"))
        assertEquals(1, graph.childCountOf("a"))
        assertTrue(graph.setParent("child", "b"))
        assertEquals(0, graph.childCountOf("a"))
        assertEquals(1, graph.childCountOf("b"))
        assertTrue(graph.setParent("child", null))
        assertEquals(0, graph.childCountOf("b"))
        assertEquals(null, graph.parentIdOf("child"))
    }

    @Test
    fun setLocalTransformCopiesValuesAndRejectsInvalidQuaternion() {
        val graph = SceneGraph3D()
        assertTrue(graph.addNode("node", "Node"))
        val transform = Transform3D(position = Vec3f(4f, 5f, 6f))
        assertTrue(graph.setLocalTransform("node", transform))
        transform.position.x = 99f
        assertTrue(graph.updateWorldTransforms())
        val out = Vec3f()
        assertTrue(graph.copyWorldPosition("node", out))
        assertEquals(4f, out.x, 1e-5f)
        assertFalse(graph.setLocalTransform(
            "node",
            Transform3D(rotation = Quaternionf(0f, 0f, 0f, 0f))
        ))
    }

    @Test
    fun removeSubtreeRemovesDescendantsAndAllowsSlotReuse() {
        val graph = SceneGraph3D(3)
        assertTrue(graph.addNode("root", "Root"))
        assertTrue(graph.addNode("child", "Child", "root"))
        assertTrue(graph.addNode("leaf", "Leaf", "child"))
        assertTrue(graph.removeSubtree("child"))
        assertTrue(graph.contains("root"))
        assertFalse(graph.contains("child"))
        assertFalse(graph.contains("leaf"))
        assertEquals(1, graph.nodeCount)
        assertTrue(graph.addNode("new", "New"))
    }

    @Test
    fun enforcesCapacityAndRejectsNonFiniteTransforms() {
        val graph = SceneGraph3D(1)
        assertFalse(graph.addNode("nan", "NaN", local = Transform3D(position = Vec3f(Float.NaN, 0f, 0f))))
        assertTrue(graph.addNode("one", "One"))
        assertFalse(graph.addNode("two", "Two"))
        assertEquals(1, graph.nodeCount)
    }

    @Test
    fun matrixCopyIsIndependentOfGraphStorage() {
        val graph = SceneGraph3D()
        assertTrue(graph.addNode("node", "Node", local = Transform3D(position = Vec3f(7f, 8f, 9f))))
        assertTrue(graph.updateWorldTransforms())
        val matrix = Mat4f()
        assertTrue(graph.copyWorldMatrix("node", matrix))
        matrix.values[12] = 100f
        val position = Vec3f()
        assertTrue(graph.copyWorldPosition("node", position))
        assertEquals(7f, position.x, 1e-5f)
    }
    @Test
    fun canonicalRootWorldPositionRebasesOnlyAtTheSceneGraphRenderBoundary() {
        val graph = SceneGraph3D(8)
        val absolute = WorldPosition.fromMeters(12_345_678.25, 250.5, -4_500_250.5)!!
        val origin = WorldPosition.fromMeters(0.0, 0.0, 0.0)!!
        val rebaser = WorldOriginRebaser(origin, 500.0)

        assertTrue(graph.addNode("world-root", "World Root"))
        assertTrue(graph.addNode("child", "Child", "world-root", Transform3D(
            position = Vec3f(1.25f, 2.0f, -3.0f)
        )))
        assertTrue(graph.updateWorldTransforms())
        assertTrue(graph.setRootWorldPosition("world-root", absolute))
        assertEquals(absolute, graph.rootWorldPosition("world-root"))
        assertFalse(graph.updateWorldTransforms())
        assertTrue(rebaser.update(absolute))
        assertTrue(graph.updateWorldTransforms(rebaser))

        val rootLocal = Vec3f()
        val childLocal = Vec3f()
        assertTrue(graph.copyWorldPosition("world-root", rootLocal))
        assertTrue(graph.copyWorldPosition("child", childLocal))
        assertEquals(0f, rootLocal.x, 1e-5f)
        assertEquals(0f, rootLocal.y, 1e-5f)
        assertEquals(0f, rootLocal.z, 1e-5f)
        assertEquals(1.25f, childLocal.x, 1e-5f)
        assertEquals(2.0f, childLocal.y, 1e-5f)
        assertEquals(-3.0f, childLocal.z, 1e-5f)

        val moved = absolute.translate(2_000.5, 0.0, -750.25)!!
        assertTrue(rebaser.update(moved))
        assertTrue(graph.setRootWorldPosition("world-root", moved))
        assertTrue(graph.updateWorldTransforms(rebaser))
        assertTrue(graph.copyWorldPosition("world-root", rootLocal))
        assertEquals(0f, rootLocal.x, 1e-5f)
        assertEquals(0f, rootLocal.y, 1e-5f)
        assertEquals(0f, rootLocal.z, 1e-5f)

        assertFalse(graph.setRootWorldPosition("child", moved))
        assertFalse(graph.setParent("world-root", "child"))
        assertTrue(graph.clearRootWorldPosition("world-root"))
        assertTrue(graph.updateWorldTransforms())
        assertTrue(graph.copyWorldPosition("world-root", rootLocal))
        assertEquals(0f, rootLocal.x, 1e-5f)
    }

    @Test
    fun canonicalWorldPositionRejectsInvalidCoordinatesAndClearsWithSubtree() {
        val graph = SceneGraph3D(4)
        assertTrue(graph.addNode("root", "Root"))
        val invalid = WorldPosition(0L, 0L, 0L, 1000.0, 0.0, 0.0)
        assertFalse(graph.setRootWorldPosition("root", invalid))
        assertTrue(graph.setRootWorldPosition("root", WorldPosition.fromMeters(10_000.0, 0.0, 0.0)!!))
        assertTrue(graph.removeSubtree("root"))
        assertEquals(null, graph.rootWorldPosition("root"))
    }

}
