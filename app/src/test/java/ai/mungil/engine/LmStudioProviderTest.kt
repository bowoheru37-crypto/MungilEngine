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
}

