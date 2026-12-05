package com.example.engine

import org.junit.Assert.*
import org.junit.Test

class RenderCommandQueueTest {
    private fun command(slot: Int, type: RenderCommandType = RenderCommandType.CREATE) =
        RenderResourceCommand(
            type,
            RenderResourceHandle(RenderResourceKind.MESH, slot, 1),
            contextGeneration = 1,
            byteCost = if (type == RenderCommandType.CREATE) 64 else 0
        )

    @Test fun queueIsBoundedAndPreservesFifoOrder() {
        val queue = RenderCommandQueue(2)
        assertTrue(queue.bindConsumerThread())
        assertTrue(queue.offer(command(0)))
        assertTrue(queue.offer(command(1)))
        assertFalse(queue.offer(command(2)))
        val received = ArrayList<Int>()
        assertEquals(2, queue.drain(8) { received += it.handle.slot })
        assertEquals(listOf(0, 1), received)
        assertEquals(0, queue.size())
    }

    @Test fun drainHonorsPerFrameBudget() {
        val queue = RenderCommandQueue(4)
        queue.bindConsumerThread()
        repeat(3) { assertTrue(queue.offer(command(it))) }
        assertEquals(1, queue.drain(1) {})
        assertEquals(2, queue.size())
    }

    @Test fun rejectsInvalidCommandsAndClosedQueue() {
        val queue = RenderCommandQueue(1)
        queue.bindConsumerThread()
        assertFalse(queue.offer(command(0).copy(contextGeneration = 0)))
        assertFalse(queue.offer(command(0).copy(byteCost = 0)))
        assertEquals(0, queue.closeAndClear())
        assertFalse(queue.offer(command(0)))
        assertTrue(queue.isClosed())
    }

    @Test fun shutdownDiscardsPendingCommands() {
        val queue = RenderCommandQueue(3)
        queue.bindConsumerThread()
        repeat(2) { assertTrue(queue.offer(command(it))) }
        assertEquals(2, queue.closeAndClear())
        assertEquals(0, queue.size())
        assertEquals(0, queue.closeAndClear())
    }

    @Test fun consumerBindingIsStable() {
        val queue = RenderCommandQueue(1)
        assertTrue(queue.bindConsumerThread())
        assertTrue(queue.bindConsumerThread())
    }
}
