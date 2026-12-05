package com.example.engine

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LocalLlmRuntimeTest {
    @Test
    fun acceptsOnlyLoopbackRuntimeEndpoints() {
        LocalLlmConfig(modelId = "test-model")
        LocalLlmConfig(baseUrl = "http://localhost:8080", modelId = "test-model")
        listOf("http://192.168.1.5:8080", "https://example.com", "http://example.com").forEach { url ->
            assertThrowsIllegalArgument { LocalLlmConfig(baseUrl = url, modelId = "test-model") }
        }
    }

    @Test
    fun enforcesSmallContextAndOutputBudgets() {
        assertThrowsIllegalArgument { LocalLlmConfig(modelId = "m", contextTokens = 8_192) }
        assertThrowsIllegalArgument { LocalLlmConfig(modelId = "m", contextTokens = 256, maxOutputTokens = 256) }
        assertThrowsIllegalArgument { LocalLlmRequest(prompt = "x".repeat(LocalLlmRequest.MAX_PROMPT_CHARS + 1)) }
    }

    @Test
    fun requiresSuccessfulWarmupBeforeGenerationAndNeverUsesCloudFallback() = runBlocking {
        val backend = FakeBackend()
        val coordinator = LocalLlmCoordinator(backend, "tiny-model")
        val before = coordinator.generate(LocalLlmRequest("Create a small platform game"))
        assertNull(before.text)
        assertEquals(LocalLlmState.DISABLED, before.state)
        val benchmark = coordinator.warmUpAndBenchmark()
        assertTrue(benchmark.passed)
        assertEquals(LocalLlmState.READY, coordinator.state)
        assertEquals("local answer", coordinator.generate(LocalLlmRequest("Explain movement")).text)
        assertEquals(2, backend.generateCalls)
    }

    @Test
    fun failedProbeLeavesRuntimeDisabled() = runBlocking {
        val coordinator = LocalLlmCoordinator(FakeBackend(available = false), "missing-model")
        val benchmark = coordinator.warmUpAndBenchmark()
        assertFalse(benchmark.passed)
        assertEquals(LocalLlmState.DISABLED, coordinator.state)
        assertNull(coordinator.generate(LocalLlmRequest("test")).text)
    }

    private fun assertThrowsIllegalArgument(block: () -> Unit) {
        try {
            block()
            throw AssertionError("Expected IllegalArgumentException")
        } catch (_: IllegalArgumentException) {
            // Expected.
        }
    }

    private class FakeBackend(private val available: Boolean = true) : LocalLlmBackend {
        override val id = "fake-local"
        var generateCalls = 0
        override suspend fun probe() = available
        override suspend fun generate(request: LocalLlmRequest): String {
            generateCalls++
            return "local answer"
        }
    }
}
