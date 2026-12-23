package ai.mungil.engine

import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.nio.charset.StandardCharsets
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class LmStudioProviderTest {
    @Test
    fun acceptsHttpsServerWithoutSpecialFlags() {
        val uri = LmStudioConfig.validateBaseUrl("https://ai.example.test:1234")
        assertEquals("https", uri.scheme)
        assertEquals("ai.example.test", uri.host)
    }

    @Test
    fun rejectsPlainHttpUnlessPrivateNetworkOptInIsEnabled() {
        assertThrows(IllegalArgumentException::class.java) {
            LmStudioConfig.validateBaseUrl("http://192.168.1.20:1234")
        }
        assertEquals(
            "192.168.1.20",
            LmStudioConfig.validateBaseUrl("http://192.168.1.20:1234", true).host
        )
    }

    @Test
    fun rejectsPlainHttpToPublicAndMetadataHostsEvenWithOptIn() {
        assertThrows(IllegalArgumentException::class.java) {
            LmStudioConfig.validateBaseUrl("http://example.com:1234", true)
        }
        assertThrows(IllegalArgumentException::class.java) {
            LmStudioConfig.validateBaseUrl("http://169.254.169.254", true)
        }
        assertThrows(IllegalArgumentException::class.java) {
            LmStudioConfig.validateBaseUrl("http://0.0.0.0:1234", true)
        }
    }

    @Test
    fun rejectsCredentialsPathsAndQueryInBaseUrl() {
        listOf(
            "https://user:pass@example.test",
            "https://example.test/v1",
            "https://example.test?token=secret"
        ).forEach { url ->
            assertThrows(IllegalArgumentException::class.java) {
                LmStudioConfig.validateBaseUrl(url)
            }
        }
    }

    @Test
    fun descriptorIsNotReadyUntilProbeSucceeds() {
        val provider = LmStudioProvider(LmStudioConfig("https://ai.example.test", "model-id"))
        assertEquals(ProviderState.AVAILABLE, provider.descriptor().state)
        assertEquals(ProviderState.READY, provider.descriptor(probedReady = true).state)
        assertTrue(provider.descriptor().isLocal)
        assertTrue("structured-json" in provider.descriptor().capabilities)
        assertTrue("embeddings" in provider.descriptor().capabilities)
    }

    @Test
    fun rejectsOversizedAndInvalidConfiguration() {
        assertThrows(IllegalArgumentException::class.java) {
            LmStudioConfig("https://ai.example.test", "x".repeat(257))
        }
        assertThrows(IllegalArgumentException::class.java) {
            LmStudioConfig("https://ai.example.test", "model", connectTimeoutMs = 100)
        }
    }

    @Test
    fun probeCompleteStructuredAndEmbedWorkAgainstLoopbackServer() = runBlocking {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/models") { ex ->
            val payload = """{"data":[{"id":"qwen2.5-7b-instruct"}]}""".toByteArray(StandardCharsets.UTF_8)
            ex.responseHeaders.add("Content-Type", "application/json")
            ex.sendResponseHeaders(200, payload.size.toLong())
            ex.responseBody.use { it.write(payload) }
        }
        server.createContext("/v1/chat/completions") { ex ->
            val body = ex.requestBody.readBytes().toString(StandardCharsets.UTF_8)
            val content = if (body.contains("json_schema")) {
                """{"summary":"Compact 2D platformer","suggestions":["Keep draw calls below 35"]}"""
            } else {
                "LM Studio loopback reply OK"
            }
            val escaped = content.replace("\"", "\\\"")
            val payload = """{"choices":[{"message":{"content":"$escaped"}}]}""".toByteArray(StandardCharsets.UTF_8)
            ex.responseHeaders.add("Content-Type", "application/json")
            ex.sendResponseHeaders(200, payload.size.toLong())
            ex.responseBody.use { it.write(payload) }
        }
        server.createContext("/v1/embeddings") { ex ->
            val payload = """{"data":[{"embedding":[0.25,0.5,0.75]}]}""".toByteArray(StandardCharsets.UTF_8)
            ex.responseHeaders.add("Content-Type", "application/json")
            ex.sendResponseHeaders(200, payload.size.toLong())
            ex.responseBody.use { it.write(payload) }
        }
        server.start()
        try {
            val provider = LmStudioProvider(
                LmStudioConfig(
                    baseUrl = "http://127.0.0.1:${server.address.port}",
                    model = "qwen2.5-7b-instruct",
                    allowInsecurePrivateNetwork = true
                )
            )
            val probe = provider.probe()
            assertTrue(probe.reachable)
            assertEquals(listOf("qwen2.5-7b-instruct"), probe.models)
            assertEquals(ProviderState.READY, probe.descriptor.state)

            val text = provider.complete(listOf(LmStudioMessage("user", "Ping")))
            assertEquals("LM Studio loopback reply OK", text)

            val schema = buildJsonObject {
                put("type", JsonPrimitive("object"))
            }
            val structured = provider.completeStructured(
                listOf(LmStudioMessage("user", "Review")),
                "mungil_game_enhancement",
                schema
            )
            assertEquals("Compact 2D platformer", structured.toString().let {
                kotlinx.serialization.json.Json.parseToJsonElement(it)
                    .let { el -> (el as kotlinx.serialization.json.JsonObject)["summary"]?.jsonPrimitive?.content }
            })

            val vectors = provider.embed(listOf("Lantern knight"))
            assertEquals(listOf(listOf(0.25, 0.5, 0.75)), vectors)
        } finally {
            server.stop(0)
        }

        val offlineProvider = LmStudioProvider(
            LmStudioConfig(baseUrl = "http://127.0.0.1:1", model = "qwen2.5-7b-instruct", allowInsecurePrivateNetwork = true)
        )
        val offlineProbe = offlineProvider.probe()
        assertFalse(offlineProbe.reachable)
        assertEquals(ProviderState.AVAILABLE, offlineProbe.descriptor.state)
    }

    @Test
    fun nativeModelCatalogLifecycleAndDownloadManagementUseBoundedV1Contracts() = runBlocking {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val seen = java.util.Collections.synchronizedList(mutableListOf<String>())
        fun respond(exchange: com.sun.net.httpserver.HttpExchange, payload: String) {
            val bytes = payload.toByteArray(StandardCharsets.UTF_8)
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/api/v1/models") { ex ->
            seen.add("GET /api/v1/models")
            respond(ex, """{"models":[{"key":"qwen/qwen3-4b","display_name":"Qwen 3 4B","type":"llm","size_bytes":1024,"max_context_length":8192,"capabilities":{"vision":true,"trained_for_tool_use":true},"loaded_instances":[{"id":"qwen-instance-1"}]}]}""")
        }
        server.createContext("/api/v1/models/load") { ex ->
            val body = ex.requestBody.readBytes().toString(StandardCharsets.UTF_8)
            seen.add("POST /api/v1/models/load $body")
            respond(ex, """{"instance_id":"qwen-instance-2","load_time_seconds":1.25,"status":"loaded"}""")
        }
        server.createContext("/api/v1/models/unload") { ex ->
            val body = ex.requestBody.readBytes().toString(StandardCharsets.UTF_8)
            seen.add("POST /api/v1/models/unload $body")
            respond(ex, """{"instance_id":"qwen-instance-2"}""")
        }
        server.createContext("/api/v1/models/download") { ex ->
            val body = ex.requestBody.readBytes().toString(StandardCharsets.UTF_8)
            seen.add("POST /api/v1/models/download $body")
            respond(ex, """{"job_id":"job_123","status":"downloading","total_size_bytes":2048,"downloaded_bytes":512}""")
        }
        server.createContext("/api/v1/models/download/status/job_123") { ex ->
            seen.add("GET /api/v1/models/download/status/job_123")
            respond(ex, """{"job_id":"job_123","status":"completed","total_size_bytes":2048,"downloaded_bytes":2048,"bytes_per_second":512.0}""")
        }
        server.start()
        try {
            val provider = LmStudioProvider(
                LmStudioConfig("http://127.0.0.1:${server.address.port}", "qwen/qwen3-4b", allowInsecurePrivateNetwork = true)
            )
            val catalog = provider.listAvailableModels()
            assertEquals(1, catalog.size)
            assertEquals("qwen/qwen3-4b", catalog.single().key)
            assertTrue(catalog.single().supportsVision)
            assertTrue(catalog.single().supportsToolUse)
            assertEquals(listOf("qwen-instance-1"), catalog.single().loadedInstanceIds)

            val loaded = provider.loadModel("qwen/qwen3-4b", contextLength = 8192, evalBatchSize = 256, flashAttention = true)
            assertEquals("qwen-instance-2", loaded.instanceId)
            assertEquals("loaded", loaded.status)
            assertEquals(1.25, loaded.loadTimeSeconds!!, 0.0001)
            assertEquals("qwen-instance-2", provider.unloadModel(loaded.instanceId))

            val started = provider.downloadModel("qwen/qwen3-4b", "Q4_K_M")
            assertEquals("job_123", started.jobId)
            assertEquals("downloading", started.status)
            assertEquals(512L, started.downloadedBytes)
            val finished = provider.getDownloadStatus("job_123")
            assertEquals("completed", finished.status)
            assertEquals(2048L, finished.downloadedBytes)
            assertTrue(seen.any { it.contains("context_length") && it.contains("8192") })
            assertTrue(seen.any { it.contains("instance_id") && it.contains("qwen-instance-2") })
            assertTrue(seen.any { it.contains("quantization") && it.contains("Q4_K_M") })
        } finally {
            server.stop(0)
        }
    }

    @Test
    fun nativeModelManagementRejectsUnsafeIdsUrlsAndResourceSettings() {
        val provider = LmStudioProvider(
            LmStudioConfig("https://ai.example.test", "qwen/qwen3-4b")
        )
        assertThrows(IllegalArgumentException::class.java) {
            kotlinx.coroutines.runBlocking { provider.loadModel("../other-model") }
        }
        assertThrows(IllegalArgumentException::class.java) {
            kotlinx.coroutines.runBlocking { provider.loadModel("qwen/qwen3-4b", contextLength = 1) }
        }
        assertThrows(IllegalArgumentException::class.java) {
            kotlinx.coroutines.runBlocking { provider.downloadModel("http://huggingface.co/org/model") }
        }
        assertThrows(IllegalArgumentException::class.java) {
            kotlinx.coroutines.runBlocking { provider.downloadModel("https://huggingface.co/org/model?token=secret") }
        }
        assertThrows(IllegalArgumentException::class.java) {
            kotlinx.coroutines.runBlocking { provider.getDownloadStatus("../job") }
        }
    }

}
