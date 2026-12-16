package com.example

import ai.mungil.engine.*
import org.junit.Assert.*
import org.junit.Test

class SandboxEngineTest {

    @Test
    fun `sandbox worldgen produces deterministic island and biomes`() {
        assertEquals(SandboxWorldGen.normalizeSeed("Mungil"), SandboxWorldGen.normalizeSeed("Mungil"))
        val a = SandboxWorldGen.createSeededIsland(4207)
        val b = SandboxWorldGen.createSeededIsland(4207)
        assertEquals(a.nodes.size, b.nodes.size)
        assertEquals(6, a.landmarks.size)
        assertEquals(SandboxBiomeId.VILLAGE, SandboxWorldGen.getRegionAt(0f, 0f))
        assertEquals(SandboxBiomeId.FOREST, SandboxWorldGen.getRegionAt(-22f, 8f))
        assertEquals(SandboxBiomeId.HIGHLANDS, SandboxWorldGen.getRegionAt(22f, -12f))
    }

    @Test
    fun `sandbox gather craft build dismantle and kael quest completes cleanly`() {
        val world = SandboxSimulation.createWorld(seed = 4207, startPlaying = true)
        assertEquals(SandboxQuestStage.MEET_KAEL, world.quest.stage)

        // Move near Kael and meet him
        val intro = SandboxSimulation.openNpcDialogue(world, null)
        assertTrue(intro.speaker.contains("Kael"))
        assertTrue(world.npc.memory.questIntroduced)

        // Grant starter resources and craft Stone Axe
        world.inventory[SandboxItemId.WOOD] = 6
        world.inventory[SandboxItemId.STONE] = 4
        val axeMsg = SandboxSimulation.craftRecipe(world, SandboxItemId.STONE_AXE)
        assertTrue(axeMsg.contains("Crafted"))
        assertEquals(1, world.inventory[SandboxItemId.STONE_AXE])

        // Craft Timber Walls and place 2 shelter blocks on valid terrain
        SandboxSimulation.craftRecipe(world, SandboxItemId.TIMBER_WALL)
        assertEquals(SandboxHotbarSlot.TIMBER_WALL, world.selectedHotbar)
        world.player.x = 6f
        world.player.z = 8f
        world.player.yaw = 0f
        SandboxSimulation.placeSelectedStructure(world)
        world.player.x = 9f
        SandboxSimulation.placeSelectedStructure(world)
        assertEquals(2, world.structures.count { it.placedByPlayer })
        assertEquals(SandboxQuestStage.REPORT_KAEL, world.quest.stage)

        // Report back to Kael to complete quest and claim reward
        val done = SandboxSimulation.openNpcDialogue(world, SandboxDialogueChoiceId.PROGRESS_QUEST)
        assertTrue(done.questCompletedNow)
        assertTrue(world.quest.completed)
        assertEquals(SandboxQuestStage.COMPLETED, world.quest.stage)
        assertTrue((world.inventory[SandboxItemId.RATION] ?: 0) >= 3)

        // Dismantle returns item to bag
        val wallBefore = world.inventory[SandboxItemId.TIMBER_WALL] ?: 0
        val dismantleMsg = SandboxSimulation.removeNearestStructure(world)
        assertTrue(dismantleMsg.contains("Dismantled"))
        assertEquals(wallBefore + 1, world.inventory[SandboxItemId.TIMBER_WALL])
    }

    @Test
    fun `sandbox berry gift increases npc trust and harvest collects node yield`() {
        val world = SandboxSimulation.createWorld(seed = 777, startPlaying = true)
        val targetNode = world.island.nodes.first { it.kind == SandboxResourceKind.BERRY }
        world.player.x = targetNode.x + 1.0f
        world.player.z = targetNode.z
        val berriesBefore = world.inventory[SandboxItemId.BERRY] ?: 0
        SandboxSimulation.harvestNearest(world)
        assertTrue(targetNode.harvested)
        assertEquals(berriesBefore + targetNode.yieldAmount, world.inventory[SandboxItemId.BERRY])

        SandboxSimulation.openNpcDialogue(world, null)
        val trustBefore = world.npc.memory.trust
        val giftTurn = SandboxSimulation.openNpcDialogue(world, SandboxDialogueChoiceId.GIFT_BERRY)
        assertEquals(trustBefore + 15, giftTurn.trust)
    }
}
