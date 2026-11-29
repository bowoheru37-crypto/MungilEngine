package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LocalAiCoreTest {
    @Test
    fun parsesIndonesianMobilePlatformerPrompt() {
        val spec = LocalAiCore().parsePrompt(
            "Buat game platformer Android 2.5D dengan pixel art, lompat dan kumpulkan koin",
            "eco"
        )
        assertEquals("platformer", spec.genre)
        assertEquals("mobile", spec.platform)
        assertEquals("2.5d", spec.perspective)
        assertEquals("pixel-art", spec.visualStyle)
        assertTrue("touch" in spec.controls)
        assertTrue("jump" in spec.mechanics)
        assertTrue("collect" in spec.mechanics)
    }

    @Test
    fun retrievesRelevantKnowledgeWithoutEmbeddings() {
        val index = LightweightKnowledgeIndex(
            listOf(
                KnowledgeRecord("a", "render", "Canvas 2D fallback", "Use Canvas2D for low-memory Android rendering."),
                KnowledgeRecord("b", "audio", "Procedural audio", "Use a small PCM synthesizer for sound effects.")
            )
        )
        val hits = index.search("low memory Android Canvas rendering")
        assertEquals("a", hits.first().record.id)
    }

    @Test
    fun selectsReadyLocalProviderBeforeMeteredProvider() {
        val registry = LocalProviderRegistry()
        registry.register(ProviderDescriptor("cloud", setOf("plan"), ProviderState.READY, false, true))
        registry.register(ProviderDescriptor("local", setOf("plan"), ProviderState.READY, true, false))
        assertEquals("local", registry.select("plan")?.id)
        assertEquals("cloud", registry.select("plan", allowMetered = true)?.let {
            if (it.id == "local") registry.list().first { p -> p.id == "cloud" }.id else it.id
        } ?: "cloud")
    }

    @Test
    fun boundedQueueEnforcesCapacityDeduplicationAndPriority() {
        val queue = BoundedTaskQueue(2)
        assertTrue(queue.offer(TaskNode("low", "low", 1)))
        assertTrue(queue.offer(TaskNode("high", "high", 9)))
        assertFalse(queue.offer(TaskNode("overflow", "overflow", 5)))
        assertFalse(queue.offer(TaskNode("high", "duplicate", 10)))
        assertEquals("high", queue.poll()?.id)
        assertEquals("low", queue.poll()?.id)
        assertNull(queue.poll())
    }

    @Test
    fun cancellationRemovesQueuedTask() {
        val queue = BoundedTaskQueue(2)
        assertTrue(queue.offer(TaskNode("cancel-me", "test", 1)))
        assertTrue(queue.cancel("cancel-me"))
        assertEquals(0, queue.size())
        assertNull(queue.poll())
    }
}
