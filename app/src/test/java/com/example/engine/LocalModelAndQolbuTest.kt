package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import kotlinx.coroutines.runBlocking

class LocalModelArtifactTest {
    @Test fun requiresHttpsAndPinnedSha256() {
        assertThrows(IllegalArgumentException::class.java) {
            LocalModelArtifact("tiny", "http://example.com/model.gguf", "a".repeat(64), 100, "Apache-2.0", "rev1")
        }
        assertThrows(IllegalArgumentException::class.java) {
            LocalModelArtifact("tiny", "https://example.com/model.gguf", "not-a-hash", 100, "Apache-2.0", "rev1")
        }
    }

    @Test fun enforcesModelSizeAndIdentityLimits() {
        assertThrows(IllegalArgumentException::class.java) {
            LocalModelArtifact("../tiny", "https://example.com/model.gguf", "a".repeat(64), 100, "Apache-2.0", "rev1")
        }
        assertThrows(IllegalArgumentException::class.java) {
            LocalModelArtifact("tiny", "https://example.com/model.gguf", "a".repeat(64), 1_600_000_000, "Apache-2.0", "rev1")
        }
        assertThrows(IllegalArgumentException::class.java) {
            LocalModelArtifact("tiny", "https://evil.example/model.gguf", "a".repeat(64), 100, "Apache-2.0", "rev1")
        }
    }
}

class QolbuLocalAiBridgeTest {
    @Test fun deterministicOfflineSpecAlwaysExistsWithoutNativeRuntime() {
        val result = QolbuLocalAiBridge().parseOffline("Game platformer Android dengan pixel art")
        assertEquals("platformer", result.spec.genre)
        assertEquals("mobile", result.spec.platform)
        assertEquals("LocalAiCore", result.source)
        assertEquals(null, result.advisory)
    }

    @Test fun optionalModelRequestFallsBackWhenNoNativeRuntimeIsConfigured() = runBlocking {
        val result = QolbuLocalAiBridge().assist("Game puzzle Android", useLocalModel = true)
        assertEquals("puzzle", result.spec.genre)
        assertEquals("LocalAiCore", result.source)
        assertEquals(null, result.advisory)
    }
}
