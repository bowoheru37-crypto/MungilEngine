package com.example

import ai.mungil.engine.*
import ai.mungil.engine.legacy.AiMcpAgent
import ai.mungil.engine.legacy.BytecodeVm
import ai.mungil.engine.legacy.GameSimulation
import ai.mungil.engine.legacy.SceneHierarchy
import ai.mungil.engine.MeshAndBlueprintGenerators
import ai.mungil.engine.QolbuCore
import ai.mungil.engine.QolbuConstants
import ai.mungil.engine.QolbuSpace3D
import ai.mungil.engine.QolbuSpace3DMath
import ai.mungil.engine.SimConfig
import ai.mungil.engine.SimInput
import ai.mungil.engine.SimProjectile
import ai.mungil.engine.Space3DConstants
import org.junit.Assert.*
import org.junit.Test

class EngineRulesTest {
    @Test
    fun `save import guard rejects oversized unsupported and abusive payloads`() {
        val validLegacy = SaveImportGuard.inspect("""{"version":"6.1.0","chapter":1}""")
        assertTrue(validLegacy.accepted)

        val unsupported = SaveImportGuard.inspect("""{"version":"99.0.0"}""")
        assertFalse(unsupported.accepted)

        val padding = "x".repeat(65 * 1024)
        val oversized = SaveImportGuard.inspect(
            """{"version":"7.0.0","padding":"$padding"}"""
        )
        assertFalse(oversized.accepted)

        val tooManyIds = (0..SaveImportGuard.MAX_WORLD_ID_LIST).joinToString(",")
        val abusiveWorld = SaveImportGuard.inspect(
            """{"version":"7.0.0","worldState":{"collectedCoins":[$tooManyIds]}}"""
        )
        assertFalse(abusiveWorld.accepted)

        val invalidCoordinate = SaveImportGuard.inspect(
            """{"version":"7.0.0","worldState":{"playerX":"NaN"}}"""
        )
        assertFalse(invalidCoordinate.accepted)
    }

    @Test
    fun `three level simulation unlocks gate and defeats boss kala`() {
        val w1 = GameSimulation.createLevelWorld(1)
        assertEquals(2, w1.shards.size)
        assertFalse(w1.gateUnlocked)
        w1.shards.forEach { sh ->
            w1.player.x = sh.x - w1.player.w * 0.5f
            w1.player.y = sh.y - w1.player.h * 0.5f
            GameSimulation.stepGameWorld(w1, SimInput(), 0.016f, SimConfig())
        }
        assertEquals(2, w1.shardsTotal)
        assertTrue(w1.gateUnlocked)

        val w3 = GameSimulation.createLevelWorld(3)
        val boss = w3.enemies.first { it.archetype == "boss_kala" }
        assertEquals(210, boss.maxHp)
        boss.hp = 10
        w3.switches.forEach { it.active = true }
        w3.shards.forEach { it.collected = true }
        w3.shardsTotal = w3.shards.size
        w3.player.x = boss.x - 10f
        w3.player.y = boss.y - 10f
        GameSimulation.stepGameWorld(w3, SimInput(attackPressed = true), 0.016f, SimConfig())
        assertTrue(boss.dead)
        assertTrue(w3.gateUnlocked)
        w3.player.x = w3.def.gate.x + 8f
        w3.player.y = w3.def.gate.y + 8f
        GameSimulation.stepGameWorld(w3, SimInput(), 0.04f, SimConfig())
        GameSimulation.stepGameWorld(w3, SimInput(), 0.016f, SimConfig())
        assertEquals("victory", w3.status)
    }

    @Test
    fun `bytecode vm compiles runs and mpak7 roundtrips losslessly`() {
        val compiled = BytecodeVm.compileBytecode("SET 10\nADD 5\nSPAWN 2\nSAY 99\nEND")
        assertTrue(compiled.errors.isEmpty())
        val result = BytecodeVm.runBytecodeVm(compiled.instructions)
        assertTrue(result.halted)
        assertEquals(15, result.registers[0])
        assertEquals(99, result.registers[1])
        assertEquals(2, result.registers[2])

        val sample = "{\"engine\":\"Mungil-V7\",\"tiles\":[1,1,1,1,1,1,0,0,0,0,0,0]}"
        val pak = BytecodeVm.packRleBytes(sample)
        assertEquals("MPAK7", pak.header)
        assertEquals(sample, BytecodeVm.unpackRleBytes(pak.bytes))
    }

    @Test
    fun `qolbu 8 stage audit and bounded event security fuzz pass`() {
        val report = QolbuCore.runQolbu8StageAudit(drawCalls = 18, heapMb = 22.0f)
        assertTrue(report.allPassed)
        assertEquals(QolbuConstants.FUZZ_EVENT_TARGET, report.fuzzEventsTested)
        assertEquals(QolbuConstants.FUZZ_EVENT_TARGET, report.fuzzBlockedCount)
    }

    @Test
    fun `qolbu space 3d lookat lod and origin rebasing work cleanly`() {
        assertEquals(0, QolbuSpace3DMath.evaluateCullAndLod(8f, true, false))
        assertEquals(1, QolbuSpace3DMath.evaluateCullAndLod(18f, true, false))
        assertEquals(2, QolbuSpace3DMath.evaluateCullAndLod(30f, true, false))
        assertEquals(-1, QolbuSpace3DMath.evaluateCullAndLod(42f, true, false))

        val rebase = QolbuSpace3DMath.evaluateOriginRebase(620f, -540f, 0f, 0f)
        assertTrue(rebase.rebased)
        assertEquals(500f, rebase.shiftX, 0.01f)
        assertEquals(-1000f, rebase.shiftZ, 0.01f)

        val space = QolbuSpace3D()
        space.setEntity(0, 0f, 0f, 0f)
        space.setEntity(1, 0f, 0f, -120f)
        val counts = space.updateAll(360f, 640f)
        assertEquals(1, counts.visible)
        assertEquals(1, counts.culled)
    }

    @Test
    fun `scene hierarchy grouping overlap detection and lowpoly mesh budget pass`() {
        val base = SceneHierarchy.createDefaultSceneEntities(1)
        val (grouped, containerId) = SceneHierarchy.groupEntitiesIntoContainer(
            base,
            listOf("ent_bowo", "ent_luma"),
            "Hero Squad"
        )
        assertNotNull(containerId)
        val ungrouped = SceneHierarchy.ungroupContainer(grouped, containerId!!)
        assertEquals(base.size, ungrouped.size)

        val moved = SceneHierarchy.updateEntityTransform(base, "ent_luma", newX = 92f, newY = 148f)
        val overlaps = SceneHierarchy.detectEntityOverlaps(moved)
        assertTrue(overlaps.any { it.aId == "ent_bowo" || it.bId == "ent_bowo" })

        val mesh = MeshAndBlueprintGenerators.generateMesh3DFromPrompt(123, "Guardian")
        assertTrue(mesh.budgetOk)
        assertTrue(mesh.triangles.size <= Space3DConstants.CHAR_TRIS_LIMIT)

        val bp = MeshAndBlueprintGenerators.generateCompleteGameBlueprint(321, "Isometric Quest")
        assertTrue(bp.budgetReport.passesA70)
    }

    @Test
    fun `save import guard rejects malformed known field types and deep nesting`() {
        val malformedSlot = SaveImportGuard.inspect("""{"version":"7.0.0","slotId":{}}""")
        assertFalse(malformedSlot.accepted)

        val malformedCoins = SaveImportGuard.inspect(
            """{"version":"7.0.0","worldState":{"collectedCoins":["1"]}}"""
        )
        assertFalse(malformedCoins.accepted)

        val malformedCoordinate = SaveImportGuard.inspect(
            """{"version":"7.0.0","worldState":{"playerX":{"value":1}}}"""
        )
        assertFalse(malformedCoordinate.accepted)

        val malformedFacing = SaveImportGuard.inspect(
            """{"version":"7.0.0","worldState":{"facing":"1"}}"""
        )
        assertFalse(malformedFacing.accepted)

        val numericVersion = SaveImportGuard.inspect("""{"version":7}""")
        assertFalse(numericVersion.accepted)

        val nested = "[".repeat(40) + "0" + "]".repeat(40)
        val excessiveDepth = SaveImportGuard.inspect(
            """{"version":"7.0.0","worldState":{"extra":$nested}}"""
        )
        assertFalse(excessiveDepth.accepted)
    }


    @Test
    fun `scene entity insertion rejects duplicates and enforces hard capacity`() {
        val base = SceneHierarchy.createDefaultSceneEntities(1)
        assertNull(SceneHierarchy.appendEntity(base, base.first()))

        val unique = base.first().copy(id = SceneHierarchy.createUniqueId("test", base))
        val expanded = SceneHierarchy.appendEntity(base, unique)
        assertNotNull(expanded)
        assertEquals(base.size + 1, expanded!!.size)

        val full = List(SceneHierarchy.MAX_SCENE_ENTITIES) { index ->
            base.first().copy(id = "entity_$index")
        }
        assertNull(SceneHierarchy.appendEntity(full, base.first().copy(id = "overflow")))

        val (grouped, containerId) = SceneHierarchy.groupEntitiesIntoContainer(
            full,
            listOf("entity_0", "entity_1")
        )
        assertNull(containerId)
        assertEquals(full, grouped)
    }

    @Test
    fun `shooter projectile population remains within fixed budget`() {
        val world = GameSimulation.createLevelWorld(1, genreId = "shooter")
        repeat(GameSimulation.MAX_PROJECTILES - 1) { index ->
            world.projectiles.add(
                SimProjectile(
                    id = 10_000 + index,
                    x = 2_000f + index,
                    y = 2_000f,
                    vx = 0f,
                    vy = 0f,
                    fromPlayer = true,
                    damage = 1,
                    life = 10f
                )
            )
        }

        GameSimulation.stepGameWorld(world, SimInput(attackPressed = true), 0.001f, SimConfig())
        assertEquals(GameSimulation.MAX_PROJECTILES, world.projectiles.size)

        world.player.attackCooldown = 0f
        GameSimulation.stepGameWorld(world, SimInput(attackPressed = true), 0.001f, SimConfig())
        assertEquals(GameSimulation.MAX_PROJECTILES, world.projectiles.size)
    }

    @Test
    fun `project metadata bounds deduplicate and cap persisted collections`() {
        val rules = (0 until 80).map { index ->
            EventRuleSpec("rule_$index", "enemy_defeated", "heal_10", true)
        } + EventRuleSpec("rule_0", "shard_collect", "score_100", false)
        val boundedRules = ProjectDataBounds.normalizeEventRules(rules)
        assertEquals(ProjectDataBounds.MAX_EVENT_RULES, boundedRules.size)
        assertEquals("rule_0", boundedRules.first().id)

        val starter = AiMcpAgent.STARTER_WIZARD_GAMES.first()
        val games = (0 until 80).map { index ->
            starter.copy(id = "game_$index", name = "Game $index")
        }
        val boundedGames = ProjectDataBounds.normalizeWizardGames(games)
        assertEquals(ProjectDataBounds.MAX_WIZARD_GAMES, boundedGames.size)
        assertEquals("game_0", boundedGames.first().id)
        assertTrue(ProjectDataBounds.resolveWizardGames(emptyList(), games).isEmpty())
        assertEquals(
            ProjectDataBounds.MAX_WIZARD_GAMES,
            ProjectDataBounds.resolveWizardGames(null, games).size
        )

        val ids = setOf("rule_reserved")
        val generatedA = ProjectDataBounds.createUniqueId("rule", ids)
        val generatedB = ProjectDataBounds.createUniqueId("rule", ids + generatedA)
        assertFalse(generatedA in ids)
        assertFalse(generatedB in ids)
        assertNotEquals(generatedA, generatedB)
    }

    @Test
    fun sceneHierarchyRejectsUnboundedAndNonFiniteEntityData() {
        val base = SceneHierarchy.createDefaultSceneEntities(1)
        assertNull(SceneHierarchy.appendEntity(base, base.first()))
        assertNull(SceneHierarchy.appendEntity(base, base.first().copy(id = "bad_name", name = "x".repeat(81))))
        assertNull(SceneHierarchy.appendEntity(base, base.first().copy(id = "bad_position", x = Float.NaN)))
        assertNull(SceneHierarchy.appendEntity(base, base.first().copy(id = "bad_scale", scaleX = Float.POSITIVE_INFINITY)))

        val valid = base.first().copy(id = "valid_new_entity")
        assertNotNull(SceneHierarchy.appendEntity(base, valid))

        val unchanged = SceneHierarchy.updateEntityTransform(
            base, "ent_bowo",
            newX = Float.NaN,
            newY = Float.POSITIVE_INFINITY,
            newScaleX = Float.NaN,
            newRotDeg = Float.NaN
        )
        assertEquals(base.first().x, unchanged.first().x, 0.001f)
        assertEquals(base.first().y, unchanged.first().y, 0.001f)
        assertEquals(base.first().scaleX, unchanged.first().scaleX, 0.001f)
        assertEquals(base.first().rotationDeg, unchanged.first().rotationDeg, 0.001f)

        val unchangedCollider = SceneHierarchy.updateEntityCollider(
            base, "ent_bowo",
            width = Float.NaN,
            height = Float.POSITIVE_INFINITY,
            radius = Float.NaN
        )
        assertEquals(base.first().collider, unchangedCollider.first().collider)

        val (grouped, containerId) = SceneHierarchy.groupEntitiesIntoContainer(
            base, listOf("ent_bowo", "ent_luma"), "N".repeat(200)
        )
        assertNotNull(containerId)
        assertEquals(80, grouped.last().name.length)
    }

    @Test
    fun groupedChildDirectEditsRemainStableAfterParentTransform() {
        val base = SceneHierarchy.createDefaultSceneEntities(1)
        val (grouped, containerId) = SceneHierarchy.groupEntitiesIntoContainer(
            base, listOf("ent_bowo", "ent_luma"), "Hero Group"
        )
        assertNotNull(containerId)
        val childMoved = SceneHierarchy.updateEntityTransform(
            grouped, "ent_bowo", newX = 120f, newY = 160f
        )
        val beforeParentMove = childMoved.first { it.id == "ent_bowo" }
        val parent = childMoved.first { it.id == containerId }
        val movedParent = SceneHierarchy.updateEntityTransform(
            childMoved, containerId!!, newX = parent.x + 12f, newY = parent.y - 7f
        )
        val afterParentMove = movedParent.first { it.id == "ent_bowo" }
        assertEquals(beforeParentMove.x + 12f, afterParentMove.x, 0.01f)
        assertEquals(beforeParentMove.y - 7f, afterParentMove.y, 0.01f)
    }

    @Test
    fun groupingRejectsAlreadyParentedChildrenWithoutCorruptingHierarchy() {
        val base = SceneHierarchy.createDefaultSceneEntities(1)
        val (grouped, containerId) = SceneHierarchy.groupEntitiesIntoContainer(
            base, listOf("ent_bowo", "ent_luma")
        )
        assertNotNull(containerId)
        val before = grouped
        val (after, secondId) = SceneHierarchy.groupEntitiesIntoContainer(
            grouped, listOf("ent_bowo", "ent_enemy_1")
        )
        assertNull(secondId)
        assertEquals(before, after)
        assertEquals(
            listOf("ent_bowo", "ent_luma"),
            after.first { it.id == containerId }.children
        )
    }

}
