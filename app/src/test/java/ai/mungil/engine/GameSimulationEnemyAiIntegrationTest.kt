package ai.mungil.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class GameSimulationEnemyAiIntegrationTest {
    private fun placePlayerNear(world: GameWorld, enemy: SimEnemy) {
        world.player.x = enemy.x - world.player.w * 0.5f - 8f
        world.player.y = enemy.y - world.player.h * 0.5f
        world.player.grounded = true
        world.player.vx = 0f
        world.player.vy = 0f
    }

    @Test
    fun nativeEnemiesUseNpcUtilityDecisionsAndValidatedWorldCommands() {
        val world = GameSimulation.createLevelWorld(1)
        val enemy = world.enemies.first()
        placePlayerNear(world, enemy)
        val startX = enemy.x

        GameSimulation.stepGameWorld(world, SimInput(), 1f / 60f, SimConfig(practiceMode = true))

        assertEquals(NpcAction3D.ATTACK, world.enemyAiAgents.first().currentIntent()?.action)
        assertEquals(NpcWorldCommandKind3D.ATTACK, enemy.aiCommand)
        assertTrue(enemy.x < startX)
        assertEquals(0, world.enemyCommandDispatcher.queuedCommands())
    }

    @Test
    fun criticalHealthIntentMovesEnemyAwayFromPlayerAfterDecisionInterval() {
        val world = GameSimulation.createLevelWorld(1)
        val enemy = world.enemies.first()
        placePlayerNear(world, enemy)
        enemy.hp = 5
        val startX = enemy.x

        repeat(7) {
            GameSimulation.stepGameWorld(world, SimInput(), 1f / 60f, SimConfig(practiceMode = true))
        }

        assertEquals(NpcAction3D.FLEE, world.enemyAiAgents.first().currentIntent()?.action)
        assertEquals(NpcWorldCommandKind3D.FLEE, enemy.aiCommand)
        assertTrue(enemy.x > startX)
    }

    @Test
    fun authoritativeCombatOutcomesAreRecordedInBoundedEnemyMemory() {
        val world = GameSimulation.createLevelWorld(1)
        val enemy = world.enemies.first()
        placePlayerNear(world, enemy)
        world.player.facing = 1
        world.player.attackTimer = 0.2f

        GameSimulation.stepGameWorld(world, SimInput(), 1f / 60f, SimConfig(practiceMode = true))

        assertEquals(enemy.maxHp - 22, enemy.hp)
        assertEquals("took-damage", world.enemyAiAgents.first().memory().latest()?.kind)
        assertEquals(0L, world.enemyAiAgents.first().memory().latest()?.tick)
    }

    @Test
    fun enemyAiAndCommandDispatchAreDeterministicAcrossIdenticalWorlds() {
        val first = GameSimulation.createLevelWorld(3)
        val second = GameSimulation.createLevelWorld(3)
        placePlayerNear(first, first.enemies.last())
        placePlayerNear(second, second.enemies.last())

        repeat(180) {
            GameSimulation.stepGameWorld(first, SimInput(), 1f / 60f, SimConfig(practiceMode = true))
            GameSimulation.stepGameWorld(second, SimInput(), 1f / 60f, SimConfig(practiceMode = true))
        }

        assertEquals(first.simulationTick, second.simulationTick)
        assertEquals(first.enemies.map { it.aiCommand }, second.enemies.map { it.aiCommand })
        assertEquals(first.enemies.map { it.x }, second.enemies.map { it.x })
        assertEquals(first.enemies.map { it.hp }, second.enemies.map { it.hp })
    }

    @Test
    fun lumaUsesNpcUtilityBrainToHealAPlayerInCriticalNeed() {
        val world = GameSimulation.createLevelWorld(1)
        world.player.hp = 30
        world.companion.healCooldown = 0f
        val input = GameSimulation.stepAi15Hz(world, AiPlayMode.COOP, 0.1f)
        assertEquals(null, input)
        assertEquals(45, world.player.hp)
        assertEquals("Luma Auto-Heal (+15 HP)", world.companion.lastActionText)
        assertEquals(NpcAction3D.HELP, world.companionAiAgent.currentIntent()?.action)
    }
}
