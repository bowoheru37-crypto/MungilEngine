package ai.mungil.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CanonicalEngineContractsTest {
    @Test
    fun sceneHierarchyEnforcesCapacityAndUniqueBoundedEntities() {
        val base = SceneHierarchy.createDefaultSceneEntities(1)
        val id = SceneHierarchy.createUniqueId("test", base)
        val candidate = SceneEntityNode(id, "Test Enemy", "enemy", x = 100f, y = 100f)
        val expanded = SceneHierarchy.appendEntity(base, candidate)
        assertNotNull(expanded)
        assertEquals(base.size + 1, expanded!!.size)
        assertNull(SceneHierarchy.appendEntity(expanded, candidate))
        val full = List(SceneHierarchy.MAX_SCENE_ENTITIES) { index ->
            candidate.copy(id = "entity_$index")
        }
        assertNull(SceneHierarchy.appendEntity(full, candidate.copy(id = "overflow")))
    }

    @Test
    fun projectMetadataBoundsAndWizardIdsAreStableContracts() {
        val rules = (0 until 90).map { index ->
            EventRuleSpec("rule_$index", "enemy_defeated", "heal_10")
        } + EventRuleSpec("rule_0", "shard_collect", "score_100")
        val normalized = ProjectDataBounds.normalizeEventRules(rules)
        assertEquals(ProjectDataBounds.MAX_EVENT_RULES, normalized.size)
        assertEquals("rule_0", normalized.first().id)

        val first = AiMcpAgent.buildWizardGameSpec(
            "  A long title  ", "Runner", "Hero", "Bowo", "NORMAL",
            "Map", 2, 3, "Sendiri", "Normal", 90
        )
        val second = AiMcpAgent.buildWizardGameSpec(
            "A long title", "Runner", "Hero", "Bowo", "NORMAL",
            "Map", 2, 3, "Sendiri", "Normal", 90, listOf(first.id)
        )
        assertTrue(first.id != second.id)
        assertTrue(first.createdAt.endsWith("Z"))
        assertTrue(ProjectDataBounds.normalizeWizardGames(listOf(first.copy(name = ""))).isEmpty())
        assertTrue(ProjectDataBounds.normalizeEventRules(listOf(EventRuleSpec("bad", "bad\ncondition", "heal_10"))).isEmpty())
        assertTrue(AiMcpAgent.isToolImplemented("spawn_entity"))
        assertFalse(AiMcpAgent.isToolImplemented("generate_asset"))
        assertEquals(7, AiMcpAgent.IMPLEMENTED_MCP_TOOL_IDS.size)
    }

    @Test
    fun cullingViewportEdgeOverloadsPreserveBoundaryBehavior() {
        assertTrue(Culling.isRectInViewport(98f, 10f, 4f, 4f, 0f, 100f, 0f, 100f, 0f))
        assertFalse(Culling.isRectInViewport(105f, 10f, 4f, 4f, 0f, 100f, 0f, 100f, 0f))
        assertTrue(Culling.isCircleInViewport(99f, 50f, 2f, 0f, 100f, 0f, 100f, 0f))
        assertFalse(Culling.isCircleInViewport(110f, 50f, 2f, 0f, 100f, 0f, 100f, 0f))
    }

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

    @Test
    fun spatialHashGridGuardsBoundsAndDeduplicatesZeroAllocQueries() {
        val grid = SpatialHashGrid(32f)
        grid.insert(1, 0f, 0f, 40f, 40f)
        grid.insert(2, 200f, 200f, 16f, 16f)
        // Non-finite and pathological negative/huge spans must remain safe and bounded.
        grid.insert(99, Float.NaN, 0f, 16f, 16f)
        grid.insert(98, 0f, 0f, -4f, 16f)
        grid.insert(3, 5000f, 5000f, 1000000f, 1000000f)

        val out = IntArray(8)
        val count = grid.queryInto(0f, 0f, 48f, 48f, out)
        assertEquals(1, count)
        assertEquals(1, out[0])

        val legacyList = grid.query(190f, 190f, 32f, 32f)
        assertEquals(listOf(2), legacyList)

        grid.clear()
        assertEquals(0, grid.queryInto(0f, 0f, 400f, 400f, out))
    }

    @Test
    fun soundEngineBytebeatEvaluatesBoundedEightBitSamples() {
        for (formula in SoundEngine.BytebeatFormula.entries) {
            for (t in listOf(-10L, 0L, 128L, 1024L, 16384L)) {
                val sample = SoundEngine.evaluateBytebeatSample(t, formula)
                assertTrue("Sample out of 0..255 range for $formula at t=$t", sample in 0..255)
            }
        }
    }
}

