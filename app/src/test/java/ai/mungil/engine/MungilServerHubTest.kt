package ai.mungil.engine

import org.junit.Assert.*
import org.junit.Test

class MungilServerHubTest {

    @Test
    fun `sceneHierarchy bridges to SceneGraph3D and S3D1 with parent container roundtrip`() {
        val base = SceneHierarchy.createDefaultSceneEntities(1)
        val firstTwo = base.take(2).map { it.id }
        val (grouped, containerId) = SceneHierarchy.groupEntitiesIntoContainer(base, firstTwo, "Hero Squad")
        assertNotNull(containerId)

        val graph = SceneHierarchy.toSceneGraph3D(grouped)
        assertNotNull(graph)
        assertEquals(grouped.size, graph!!.nodeCount)
        assertEquals(2, graph.childCountOf(containerId!!))

        val outPos = Vec3f()
        assertTrue(graph.copyWorldPosition(firstTwo[0], outPos))
        assertTrue(outPos.isFinite())

        val s3d1Bytes = SceneHierarchy.exportSceneS3d1(grouped)
        assertNotNull(s3d1Bytes)
        val (decoded, msg) = SceneHierarchy.importSceneS3d1(s3d1Bytes!!)
        assertNotNull(msg, decoded)
        assertEquals(grouped.size, decoded!!.size)
        val decodedContainer = decoded.first { it.id == containerId }
        assertEquals("container", decodedContainer.kind)
        assertEquals(2, decodedContainer.children.size)
    }

    @Test
    fun `mungilServerHub snapshot verifies all standalone servers and subsystem domains`() {
        val entities = SceneHierarchy.createDefaultSceneEntities(2)
        val matrix = MungilServerHub.snapshotCapabilities(entities)

        assertTrue(matrix.standaloneMungilOnly)
        assertEquals(7, matrix.servers.size)
        assertTrue(matrix.servers.all { it.operational })
        assertEquals(entities.size, matrix.activeSceneNodes)
        assertTrue(matrix.s3d1VerifiedBytes > 0)
        assertEquals(16, matrix.implementedMcpTools)
        assertEquals(16, matrix.totalMcpTools)
    }

    @Test
    fun `domain servers delegate cleanly to canonical physics audio render and security owners`() {
        val dt = MungilServerHub.PhysicsServer.validateDelta(0.5f)
        assertTrue(dt <= QolbuConstants.DT_MAX_SEC)
        assertFalse(MungilServerHub.PhysicsServer.checkTeleport(0f, 0f, 999f, 999f))

        val spatial = MungilServerHub.AudioServer.evaluateSpatialPan(0f, 0f, 4f, 0f)
        assertNotNull(spatial)
        assertTrue(spatial!!.rightGain > spatial.leftGain)

        val quality = MungilServerHub.RenderServer.evaluateAdaptiveQuality(16.6f, ThermalPressure.NONE)
        assertTrue(quality.resolutionScale in 0.5f..1f)

        val bytecodeCheck = MungilServerHub.SecurityServer.verifyBytecode("SET 10\nADD 5\nEND")
        assertTrue(bytecodeCheck.valid)

        val corrupted = ByteArray(4) { 0x00 }
        val (rejectedNodes, _) = MungilServerHub.SceneServer.importVerifiedS3d1(corrupted)
        assertNull(rejectedNodes)
    }
}
