package com.example.engine

import ai.mungil.engine.SimConfig
import ai.mungil.engine.SimEvent
import ai.mungil.engine.SimInput

import ai.mungil.engine.SimConfig
import ai.mungil.engine.SimEvent
import ai.mungil.engine.SimInput

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class GameSimulationEventBufferTest {
    @Test
    fun reusableEventBufferMatchesLegacyStepOutputAndAppends() {
        val legacyWorld = GameSimulation.createLevelWorld(1)
        val bufferedWorld = GameSimulation.createLevelWorld(1)
        legacyWorld.player.grounded = true
        bufferedWorld.player.grounded = true

        val input = SimInput(jumpPressed = true, jumpHeld = true)
        val config = SimConfig()
        val expected = GameSimulation.stepGameWorld(legacyWorld, input, 1f / 60f, config)

        val reusable = mutableListOf(SimEvent("preexisting"))
        GameSimulation.stepGameWorldInto(
            world = bufferedWorld,
            rawInput = input,
            rawDt = 1f / 60f,
            cfg = config,
            events = reusable
        )

        assertEquals(SimEvent("preexisting"), reusable.first())
        assertEquals(expected, reusable.drop(1))
        assertTrue(expected.any { it.type == "jump" })
        assertEquals(legacyWorld.player.x, bufferedWorld.player.x, 0f)
        assertEquals(legacyWorld.player.y, bufferedWorld.player.y, 0f)
    }

    @Test
    fun inactiveWorldDoesNotModifyCallerOwnedEventBuffer() {
        val world = GameSimulation.createLevelWorld(1)
        world.status = "paused"
        val existing = mutableListOf(SimEvent("keep"))

        GameSimulation.stepGameWorldInto(
            world = world,
            rawInput = SimInput(),
            rawDt = 1f / 60f,
            cfg = SimConfig(),
            events = existing
        )

        assertEquals(listOf(SimEvent("keep")), existing)
    }
}
