package com.example.engine

import org.junit.Assert.assertEquals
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
    fun rejectsPlainHttpToPublicHostsEvenWithOptIn() {
        assertThrows(IllegalArgumentException::class.java) {
            LmStudioConfig.validateBaseUrl("http://example.com:1234", true)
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
}
