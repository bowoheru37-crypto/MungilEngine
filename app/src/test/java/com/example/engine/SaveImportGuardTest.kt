package com.example.engine

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SaveImportGuardTest {
    @Test
    fun acceptsBoundedSupportedSaveStructure() {
        val json = """{"version":"7.0.0","slotId":"1","gameTitle":"Test","worldState":{"playerX":12.5,"playerY":4.0,"time":0.0,"facing":1,"vnStep":0,"collectedShards":[0,1]}}"""
        assertTrue(SaveImportGuard.inspect(json).accepted)
    }

    @Test
    fun rejectsUtf8PayloadAboveByteLimit() {
        val json = """{"version":"7.0.0","gameTitle":"${"é".repeat(SaveImportGuard.MAX_IMPORT_BYTES / 2 + 1)}"}"""
        assertFalse(SaveImportGuard.inspect(json).accepted)
    }

    @Test
    fun rejectsExcessiveNestingBeforeParsing() {
        val nested = "[".repeat(SaveImportGuard.MAX_JSON_NESTING_DEPTH + 1) +
            "0" +
            "]".repeat(SaveImportGuard.MAX_JSON_NESTING_DEPTH + 1)
        val json = """{"version":"7.0.0","extra":$nested}"""
        assertFalse(SaveImportGuard.inspect(json).accepted)
    }

    @Test
    fun rejectsInvalidWorldIdentifiersAndNonFiniteNumbers() {
        val invalidId = """{"version":"7.0.0","worldState":{"collectedCoins":[-1]}}"""
        val invalidNumber = """{"version":"7.0.0","worldState":{"playerX":1e999}}"""
        assertFalse(SaveImportGuard.inspect(invalidId).accepted)
        assertFalse(SaveImportGuard.inspect(invalidNumber).accepted)
    }

    @Test
    fun rejectsMalformedJsonAndUnsupportedVersions() {
        assertFalse(SaveImportGuard.inspect("""{"version":""").accepted)
        assertFalse(SaveImportGuard.inspect("""{"version":"9.0.0"}""").accepted)
    }
}
