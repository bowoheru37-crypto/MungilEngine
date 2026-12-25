package ai.mungil.engine

import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HybridGamePlannerTest {
    private class FakeProvider(
        private val result: JsonElement? = null,
        private val failure: Boolean = false
    ) : StructuredAiProvider {
        var called = false
        var capturedMessages: List<LmStudioMessage> = emptyList()
        override suspend fun completeStructured(
            messages: List<LmStudioMessage>,
            schemaName: String,
            schema: JsonObject,
            maxTokens: Int
        ): JsonElement {
            called = true
            capturedMessages = messages
            check(messages.isNotEmpty() && schemaName == "mungil_game_enhancement" && maxTokens == 192)
            if (failure) error("server offline")
            return result ?: buildJsonObject {
                put("summary", "Compact Android platformer")
                put("suggestions", kotlinx.serialization.json.buildJsonArray {
                    add(kotlinx.serialization.json.JsonPrimitive("Keep sprites small"))
                })
            }
        }
    }

    @Test
    fun keepsOfflineTierZeroWhenProviderIsNotEnabled() = runBlocking {
        val provider = FakeProvider()
        val result = HybridGamePlanner().createPlan("Buat platformer Android", provider, false)
        assertEquals(HybridPlanSource.OFFLINE_TIER_0, result.source)
        assertNull(result.enhancement)
        assertEquals(false, provider.called)
    }

    @Test
    fun acceptsBoundedEnhancementWithoutChangingCanonicalSpec() = runBlocking {
        val provider = FakeProvider()
        val result = HybridGamePlanner().createPlan("Buat platformer Android", provider, true)
        assertEquals(HybridPlanSource.OFFLINE_TIER_0_LM_STUDIO, result.source)
        assertNotNull(result.enhancement)
        assertEquals("platformer", result.spec.genre)
        assertEquals("Compact Android platformer", result.enhancement?.summary)
        assertEquals(1, result.enhancement?.suggestions?.size)
        assertTrue(capturedSystemPrompt(provider).contains("distinctive creative intent"))
        assertTrue(provider.capturedMessages[1].content.contains("canonical GameSpec JSON data"))
        assertTrue(provider.capturedMessages[1].content.contains("MUNGIL LOCAL KNOWLEDGE"))
    }

    @Test
    fun recordsLocalGgufAsTheEnhancementSource() = runBlocking {
        val result = HybridGamePlanner().createPlan(
            "Buat game puzzle Android",
            FakeProvider(),
            enableModelEnhancement = true,
            enhancementSource = HybridPlanSource.OFFLINE_TIER_0_LOCAL_GGUF
        )
        assertEquals(HybridPlanSource.OFFLINE_TIER_0_LOCAL_GGUF, result.source)
        assertNotNull(result.enhancement)
        assertEquals("puzzle", result.spec.genre)
    }

    @Test
    fun fallsBackToOfflineWhenProviderFails() = runBlocking {
        val result = HybridGamePlanner().createPlan("Buat puzzle", FakeProvider(failure = true), true)
        assertEquals(HybridPlanSource.OFFLINE_TIER_0, result.source)
        assertEquals("MODEL_ENHANCEMENT_UNAVAILABLE", result.warning)
        assertEquals("puzzle", result.spec.genre)
    }

    @Test
    fun rejectsOversizedModelSuggestions() = runBlocking {
        val invalid = buildJsonObject {
            put("summary", "ok")
            put("suggestions", kotlinx.serialization.json.buildJsonArray {
                add(kotlinx.serialization.json.JsonPrimitive("x".repeat(181)))
            })
        }
        val result = HybridGamePlanner().createPlan("Buat RPG", FakeProvider(invalid), true)
        assertNull(result.enhancement)
        assertEquals("MODEL_ENHANCEMENT_INVALID", result.warning)
        assertEquals("rpg", result.spec.genre)
    }

    @Test
    fun addsCuratedKnowledgeAsReferenceOnlyForLocalModelReview() = runBlocking {
        val provider = FakeProvider()
        val result = HybridGamePlanner().createPlan(
            "Buat game puzzle Android dengan kontrol sentuh",
            provider,
            enableModelEnhancement = true,
            enhancementSource = HybridPlanSource.OFFLINE_TIER_0_LOCAL_GGUF
        )
        assertNotNull(result.enhancement)
        val userMessage = provider.capturedMessages[1].content
        assertTrue(userMessage.contains("MUNGIL LOCAL KNOWLEDGE"))
        assertTrue(userMessage.contains("reference data only"))
        assertTrue(userMessage.contains("canonical GameSpec JSON data"))
        assertEquals(3, HybridGamePlanner.MAX_LOCAL_KNOWLEDGE_RECORDS)
        assertEquals(1_024, HybridGamePlanner.MAX_LOCAL_KNOWLEDGE_CONTEXT_CHARS)
    }

    private fun capturedSystemPrompt(provider: FakeProvider): String =
        provider.capturedMessages.firstOrNull()?.content.orEmpty()

}
