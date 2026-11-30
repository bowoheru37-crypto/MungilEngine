package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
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
    fun rejectsOversizedPromptBeforeBuildingDerivedFacts() {
        assertThrows(IllegalArgumentException::class.java) {
            LocalAiCore().parsePrompt("x".repeat(LocalAiCore.MAX_PROMPT_CHARS + 1))
        }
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
    fun knowledgeIndexCapsRecordsAndRejectsOversizedDocuments() {
        val index = LightweightKnowledgeIndex()
        repeat(LightweightKnowledgeIndex.MAX_RECORDS + 10) { i ->
            index.add(KnowledgeRecord("record-$i", "test", "Title $i", "bounded body"))
        }
        assertEquals(LightweightKnowledgeIndex.MAX_RECORDS, index.size())
        assertThrows(IllegalArgumentException::class.java) {
            index.add(KnowledgeRecord("too-large", "test", "Title", "x".repeat(LightweightKnowledgeIndex.MAX_BODY_CHARS + 1)))
        }
    }

    @Test
    fun selectsReadyLocalProviderBeforeMeteredProvider() {
        val registry = LocalProviderRegistry()
        registry.register(ProviderDescriptor("cloud", setOf("plan"), ProviderState.READY, false, true))
        registry.register(ProviderDescriptor("local", setOf("plan"), ProviderState.READY, true, false))
        assertEquals("local", registry.select("plan")?.id)
        assertEquals("local", registry.select("plan", allowMetered = true)?.id)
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
    fun cancelledTaskIdCanBeSafelyReused() {
        val queue = BoundedTaskQueue(2)
        assertTrue(queue.offer(TaskNode("reusable", "old", 1)))
        assertTrue(queue.cancel("reusable"))
        assertTrue(queue.offer(TaskNode("reusable", "new", 9)))
        assertEquals("new", queue.poll()?.kind)
        assertEquals(0, queue.size())
    }

    @Test
    fun cancellationRemovesQueuedTask() {
        val queue = BoundedTaskQueue(2)
        assertTrue(queue.offer(TaskNode("cancel-me", "test", 1)))
        assertTrue(queue.cancel("cancel-me"))
        assertEquals(0, queue.size())
        assertNull(queue.poll())
    }
    @Test
    fun knowledgeIndexUpdatesExistingDocumentWithoutStaleStatistics() {
        val index = LightweightKnowledgeIndex(
            listOf(
                KnowledgeRecord("same", "render", "Old title", "obsolete keyword only"),
                KnowledgeRecord("other", "audio", "Audio", "sound synthesis")
            )
        )
        index.add(KnowledgeRecord("same", "render", "New Canvas", "fast low memory renderer"))
        assertEquals("same", index.search("Canvas low memory").first().record.id)
        assertTrue(index.search("obsolete keyword").isEmpty())
        assertEquals(2, index.size())
    }

    @Test
    fun knowledgeIndexEvictionKeepsDocumentFrequencyConsistent() {
        val index = LightweightKnowledgeIndex()
        repeat(LightweightKnowledgeIndex.MAX_RECORDS) { i ->
            index.add(KnowledgeRecord("doc-$i", "test", "shared", if (i == 0) "common evictedtoken" else "common term $i"))
        }
        index.add(KnowledgeRecord("new", "test", "fresh renderer", "unique render term"))
        assertEquals(LightweightKnowledgeIndex.MAX_RECORDS, index.size())
        assertEquals("new", index.search("unique renderer").first().record.id)
        assertTrue(index.search("evictedtoken").isEmpty())
    }

}
