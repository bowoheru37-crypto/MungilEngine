package com.example.engine

import ai.mungil.engine.GameSimulation
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class Gles3GameWorldSnapshotPublisherTest {
    @Test
    fun publishesLevelGeometryAndLiveEntitiesIntoReusableSnapshot() {
        val world = GameSimulation.createLevelWorld(1)
        val buffer = Gles3FrameSnapshotBuffer(128)
        val publisher = Gles3GameWorldSnapshotPublisher(buffer)
        val destination = Gles3FrameSnapshot(128)

        assertTrue(publisher.publish(world, 1L))
        assertTrue(buffer.consumeInto(destination))
        assertEquals(1L, destination.frameId)
        assertTrue(destination.entityCount > 1)
        // Ground is the first primitive and has a positive, world-sized extent.
        assertEquals(world.def.worldWidth, destination.scales[0])
        assertEquals(world.def.groundY + 42f, destination.positions[1])
        // Player follows ground, level platforms and gate.
        val playerIndex = 1 + world.def.platforms.size + 1
        val playerOffset = playerIndex * 3
        assertEquals(world.player.x + world.player.w * 0.5f, destination.positions[playerOffset])
        assertEquals(world.player.y + world.player.h * 0.5f, destination.positions[playerOffset + 1])
    }

    @Test
    fun capacityOverflowDoesNotPublishPartialFrame() {
        val world = GameSimulation.createLevelWorld(1)
        val buffer = Gles3FrameSnapshotBuffer(2)
        val publisher = Gles3GameWorldSnapshotPublisher(buffer, 2)

        assertFalse(publisher.publish(world, 7L))
        assertEquals(Long.MIN_VALUE, buffer.latestFrameId())
    }

    @Test
    fun collectedPickupsAreExcludedFromPublishedFrame() {
        val world = GameSimulation.createLevelWorld(1)
        val buffer = Gles3FrameSnapshotBuffer(128)
        val publisher = Gles3GameWorldSnapshotPublisher(buffer)
        val destination = Gles3FrameSnapshot(128)
        val before = run {
            assertTrue(publisher.publish(world, 1L))
            assertTrue(buffer.consumeInto(destination))
            destination.entityCount
        }

        world.shards.forEach { it.collected = true }
        world.coins.forEach { it.collected = true }
        assertTrue(publisher.publish(world, 2L))
        assertTrue(buffer.consumeInto(destination))
        assertEquals(before - world.shards.size - world.coins.size, destination.entityCount)
    }
}
