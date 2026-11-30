package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import kotlinx.coroutines.runBlocking

class LocalModelArtifactTest {
    @Test fun requiresHttpsAndPinnedSha256() {
        assertThrows(IllegalArgumentException::class.java) {
            LocalModelArtifact("tiny", "http://huggingface.co/demo/model/resolve/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/model.gguf", "a".repeat(64), 100, "Apache-2.0", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
        }
        assertThrows(IllegalArgumentException::class.java) {
            LocalModelArtifact("tiny", "https://huggingface.co/demo/model/resolve/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/model.gguf", "not-a-hash", 100, "Apache-2.0", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
        }
    }

    @Test fun enforcesModelSizeAndIdentityLimits() {
        assertThrows(IllegalArgumentException::class.java) {
            LocalModelArtifact("../tiny", "https://huggingface.co/demo/model/resolve/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/model.gguf", "a".repeat(64), 100, "Apache-2.0", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
        }
        assertThrows(IllegalArgumentException::class.java) {
            LocalModelArtifact("tiny", "https://huggingface.co/demo/model/resolve/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/model.gguf", "a".repeat(64), 1_600_000_000, "Apache-2.0", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
        }
        assertThrows(IllegalArgumentException::class.java) {
            LocalModelArtifact("tiny", "https://evil.example/demo/model/resolve/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/model.gguf", "a".repeat(64), 100, "Apache-2.0", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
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
