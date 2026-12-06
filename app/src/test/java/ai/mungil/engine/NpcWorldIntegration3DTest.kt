package ai.mungil.engine

import org.junit.Assert.*
import org.junit.Test

class NpcWorldIntegration3DTest {
    private fun intent(
        action: NpcAction3D,
        target: Int = -1,
        tick: Long = 4L,
        utility: Int = 70
    ) = NpcIntent3D("npc-01", action, target, utility, NpcMood3D.ALERT, tick, "neutral", "unit-test")

    @Test fun translatesMovementAndCombatIntentsWithoutExecutingWorldActions() {
        assertEquals(NpcWorldCommandKind3D.PATROL, NpcIntentWorldBridge3D.translate(intent(NpcAction3D.PATROL))?.kind)
        assertEquals(NpcWorldCommandKind3D.FLEE, NpcIntentWorldBridge3D.translate(intent(NpcAction3D.FLEE))?.kind)
        assertEquals(NpcWorldCommandKind3D.ATTACK, NpcIntentWorldBridge3D.translate(intent(NpcAction3D.ATTACK, 9))?.kind)
        assertEquals(NpcWorldCommandKind3D.DEFEND, NpcIntentWorldBridge3D.translate(intent(NpcAction3D.DEFEND))?.kind)
        assertEquals(NpcWorldCommandKind3D.FOLLOW, NpcIntentWorldBridge3D.translate(intent(NpcAction3D.FOLLOW, 0))?.kind)
    }

    @Test fun rejectsTargetRequiredActionsWithoutTarget() {
        listOf(
            NpcAction3D.ATTACK, NpcAction3D.HELP, NpcAction3D.FOLLOW, NpcAction3D.TALK,
            NpcAction3D.TRADE, NpcAction3D.INTERACT, NpcAction3D.SCAVENGE,
            NpcAction3D.TRACK, NpcAction3D.STEALTH_APPROACH
        ).forEach { action ->
            assertNull("Expected target for $action", NpcIntentWorldBridge3D.translate(intent(action)))
        }
    }

    @Test fun acceptsTargetlessFallbackForRestAndEscape() {
        assertNotNull(NpcIntentWorldBridge3D.translate(intent(NpcAction3D.IDLE)))
        assertNotNull(NpcIntentWorldBridge3D.translate(intent(NpcAction3D.FLEE)))
    }

    @Test fun queueIsBoundedFifoAndDoesNotOverwriteOnOverflow() {
        val queue = NpcWorldCommandQueue3D(2)
        val first = NpcIntentWorldBridge3D.translate(intent(NpcAction3D.PATROL))!!
        val second = NpcIntentWorldBridge3D.translate(intent(NpcAction3D.GUARD, 7))!!
        assertTrue(queue.offer(first))
        assertTrue(queue.offer(second))
        assertFalse(queue.offer(first))
        assertEquals(1L, queue.rejectedCount)
        assertEquals(first, queue.poll())
        assertEquals(second, queue.poll())
        assertNull(queue.poll())
    }

    @Test fun dispatcherHonorsPerUpdateBudgetAndRetainsBacklog() {
        val dispatcher = NpcWorldCommandDispatcher3D(NpcWorldCommandQueue3D(8))
        repeat(5) { assertTrue(dispatcher.enqueue(intent(NpcAction3D.PATROL, tick = it.toLong()))) }
        val seen = ArrayList<Long>()
        val consumer = NpcWorldCommandConsumer3D { command -> seen.add(command.decisionTick); true }
        assertEquals(2, dispatcher.dispatch(consumer, 2))
        assertEquals(3, dispatcher.queuedCommands())
        assertEquals(3, dispatcher.dispatch(consumer, 10))
        assertEquals(listOf(0L, 1L, 2L, 3L, 4L), seen)
    }

    @Test fun rejectedConsumerCommandsStillConsumeThePerUpdateBudget() {
        val dispatcher = NpcWorldCommandDispatcher3D(NpcWorldCommandQueue3D(8))
        repeat(5) { assertTrue(dispatcher.enqueue(intent(NpcAction3D.PATROL, tick = it.toLong()))) }
        var attempts = 0
        val rejectingConsumer = NpcWorldCommandConsumer3D {
            attempts++
            false
        }
        assertEquals(0, dispatcher.dispatch(rejectingConsumer, 2))
        assertEquals(2, attempts)
        assertEquals(3, dispatcher.queuedCommands())
    }

    @Test fun queueRejectsCommandsWithMissingRequiredTargets() {
        val queue = NpcWorldCommandQueue3D(2)
        val invalidAttack = NpcWorldCommand3D(
            "npc-01", NpcWorldCommandKind3D.ATTACK, -1, 70,
            NpcMood3D.ALERT, 4L, "unit-test"
        )
        assertFalse(queue.offer(invalidAttack))
        assertEquals(1L, queue.rejectedCount)
        assertEquals(0, queue.size)
    }

    @Test fun invalidIntentIsRejectedBeforeQueueing() {
        val dispatcher = NpcWorldCommandDispatcher3D()
        val valid = intent(NpcAction3D.PATROL)
        assertFalse(dispatcher.enqueue(intent(NpcAction3D.ATTACK, target = -1)))
        assertFalse(dispatcher.enqueue(intent(NpcAction3D.PATROL, utility = 101)))
        assertFalse(dispatcher.enqueue(valid.copy(npcId = "bad" + 10.toChar() + "id")))
        assertFalse(dispatcher.enqueue(valid.copy(npcId = "x".repeat(65))))
        assertFalse(dispatcher.enqueue(valid.copy(targetEntity = -2)))
        assertFalse(dispatcher.enqueue(valid.copy(decisionTick = -1L)))
        assertFalse(dispatcher.enqueue(valid.copy(reasonCode = "")))
        assertFalse(dispatcher.enqueue(valid.copy(reasonCode = "bad reason")))
        assertEquals(0, dispatcher.queuedCommands())
    }

    @Test fun worldEventsEnterBoundedNpcMemoryOnlyAfterValidation() {
        val agent = NpcAgent3D(NpcProfile3D("npc-01", "Raka", "guard"))
        assertTrue(NpcWorldMemoryBridge3D.record(agent, "quest-complete", 7, 80, 12))
        assertEquals(7, agent.memory().latest()?.subjectEntity)
        assertFalse(NpcWorldMemoryBridge3D.record(agent, "bad" + 10.toChar() + "event", 7, 0, 13))
        assertFalse(NpcWorldMemoryBridge3D.record(agent, "future", 7, 0, -1))
        assertEquals(1, agent.memory().count())
    }

    @Test fun commandAndQueueBoundsAreEnforced() {
        assertThrows(IllegalArgumentException::class.java) { NpcWorldCommandQueue3D(0) }
        assertThrows(IllegalArgumentException::class.java) {
            NpcWorldCommandQueue3D(NpcWorldCommandQueue3D.MAX_CAPACITY + 1)
        }
        assertFalse(NpcWorldCommand3D("", NpcWorldCommandKind3D.REST, -1, 1, NpcMood3D.CALM, 0, "ok").isValid())
    }
}
