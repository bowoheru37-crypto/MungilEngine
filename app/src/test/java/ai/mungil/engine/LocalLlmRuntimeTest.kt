package ai.mungil.engine

import kotlinx.coroutines.runBlocking
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.nio.charset.StandardCharsets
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

    @Test
    fun coordinatorCancelAndCloseDelegateBackendLifecycle() = runBlocking {
        val backend = LifecycleBackend()
        val coordinator = LocalLlmCoordinator(backend, "managed-model")
        assertTrue(coordinator.warmUpAndBenchmark().passed)
        coordinator.cancel()
        assertEquals(1, backend.cancelCalls)
        coordinator.close()
        assertEquals(2, backend.cancelCalls)
        assertEquals(1, backend.closeCalls)
        assertEquals(LocalLlmState.DISABLED, coordinator.state)
    }

    private class LifecycleBackend : LocalLlmBackend {
        override val id = "lifecycle-test"
        var cancelCalls = 0
        var closeCalls = 0
        override suspend fun probe() = true
        override suspend fun generate(request: LocalLlmRequest) = "ready"
        override fun cancel() { cancelCalls++ }
        override suspend fun close() { closeCalls++ }
    }


    @Test
    fun ollamaConfigRequiresTlsOrExplicitPrivateNetworkOptIn() {
        OllamaLocalLlmConfig(modelId = "qwen3:4b")
        assertThrowsIllegalArgument {
            OllamaLocalLlmConfig(baseUrl = "http://192.168.1.20:11434", modelId = "qwen3:4b")
        }
        OllamaLocalLlmConfig(
            baseUrl = "http://192.168.1.20:11434",
            modelId = "qwen3:4b",
            allowInsecurePrivateNetwork = true
        )
        assertThrowsIllegalArgument {
            OllamaLocalLlmConfig(baseUrl = "http://example.com:11434", modelId = "qwen3:4b", allowInsecurePrivateNetwork = true)
        }
    }

    @Test
    fun ollamaBackendUsesExistingLocalCoordinatorAndOpenAiCompatibleContracts() = runBlocking {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val requests = java.util.Collections.synchronizedList(mutableListOf<String>())
        fun respond(exchange: com.sun.net.httpserver.HttpExchange, payload: String) {
            val bytes = payload.toByteArray(StandardCharsets.UTF_8)
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/models") { ex ->
            requests.add("models:${ex.requestHeaders.getFirst("Authorization")}")
            respond(ex, """{"data":[{"id":"qwen3:4b","object":"model"}]}""")
        }
        server.createContext("/v1/chat/completions") { ex ->
            val body = ex.requestBody.readBytes().toString(StandardCharsets.UTF_8)
            requests.add("chat:$body")
            respond(ex, """{"choices":[{"message":{"content":"Ollama local response"}}]}""")
        }
        server.start()
        try {
            val config = OllamaLocalLlmConfig(
                baseUrl = "http://127.0.0.1:${server.address.port}",
                modelId = "qwen3:4b",
                apiToken = "local-test-token"
            )
            val backend = OllamaLocalAiBackend(config)
            val coordinator = LocalLlmCoordinator(backend, config.modelId)
            val benchmark = coordinator.warmUpAndBenchmark()
            assertTrue(benchmark.passed)
            assertEquals(LocalLlmState.READY, coordinator.state)
            val result = coordinator.generate(LocalLlmRequest("Explain deterministic movement"))
            assertEquals("Ollama local response", result.text)
            assertEquals(1, requests.count { it.startsWith("models:") })
            assertTrue(requests.filter { it.startsWith("models:") }.all { it.endsWith("Bearer local-test-token") })
            assertTrue(requests.any { it.startsWith("chat:") && it.contains("\"model\":\"qwen3:4b\"") })
        } finally {
            server.stop(0)
        }
    }

    @Test
    fun failedWarmupClosesBackendExactlyOnceWhenNativeAllocationFails() = runBlocking {
        val backend = ThrowingWarmupBackend(OutOfMemoryError("simulated native allocation failure"))
        val coordinator = LocalLlmCoordinator(backend, "oom-model")
        try {
            coordinator.warmUpAndCloseOnFailure()
            throw AssertionError("Expected simulated allocation failure")
        } catch (_: OutOfMemoryError) {
            assertEquals(1, backend.closeCalls)
            assertEquals(LocalLlmState.DISABLED, coordinator.state)
        }
    }

    @Test
    fun cancelledWarmupClosesBackendExactlyOnceBeforePropagatingCancellation() = runBlocking {
        val backend = ThrowingWarmupBackend(kotlinx.coroutines.CancellationException("simulated decode cancellation"))
        val coordinator = LocalLlmCoordinator(backend, "cancelled-model")
        try {
            coordinator.warmUpAndCloseOnFailure()
            throw AssertionError("Expected cancellation")
        } catch (_: kotlinx.coroutines.CancellationException) {
            assertEquals(1, backend.closeCalls)
            assertEquals(LocalLlmState.DISABLED, coordinator.state)
        }
    }

    private class ThrowingWarmupBackend(private val failure: Throwable) : LocalLlmBackend {
        override val id = "throwing-warmup"
        var closeCalls = 0
        override suspend fun probe() = true
        override suspend fun generate(request: LocalLlmRequest): String = throw failure
        override suspend fun close() { closeCalls++ }
    }

}
