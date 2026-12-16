package com.example

import ai.mungil.engine.BytecodeVm
import com.example.ui.GeminiAiService
import org.junit.Assert.*
import org.junit.Test

class GeminiStudioViewModelTest {
    @Test
    fun `parseGameScriptJson compiles sanitized bytecode runs VM and normalizes event rules`() {
        val rawJson = """
            {
              "scriptTitle": "Boss Kala Counter Wave",
              "summary": "Initializes lantern charge, spawns 2 wisps, and rewards shard collection.",
              "bytecodeLines": ["SET 12", "ADD 8", "SPAWN 2", "SAY 42", "INVALID_OP 99"],
              "eventRules": [
                {"condition": "shard_collect", "action": "score_100"},
                {"condition": "enemy_defeated", "action": "heal_10"}
              ],
              "fsmDsl": "IDLE -> CHARGE [shard], CHARGE -> STRIKE [attack]"
            }
        """.trimIndent()

        val result = GeminiAiService.parseGameScriptJson(rawJson)

        assertEquals("Boss Kala Counter Wave", result.scriptTitle)
        assertTrue(result.compiled.errors.isEmpty())
        assertTrue(BytecodeVm.verifyBytecode(result.compiled.instructions).valid)
        assertNotNull(result.vmResult)
        assertTrue(result.vmResult!!.halted)
        assertEquals(20, result.vmResult!!.registers[0])
        assertEquals(42, result.vmResult!!.registers[1])
        assertEquals(2, result.vmResult!!.registers[2])
        assertEquals(2, result.eventRules.size)
        assertEquals("shard_collect", result.eventRules[0].condition)
        assertTrue(result.bytecodeSource.endsWith("END"))
    }

    @Test
    fun `parseProceduralAssetJson builds 16x16 pixel grid sanitized palette and playable sfx spec`() {
        val row = "....11223344...."
        val rowsJson = (0 until 16).joinToString(",") { "\"$row\"" }
        val rawJson = """
            {
              "assetName": "Storm Lantern Relic",
              "category": "sprite_16x16",
              "description": "Glowing cyan crystal lantern pickup with harmonic chime.",
              "paletteHex": ["#38bdf8", "#34d399", "not_a_hex", "#F43F5E"],
              "spriteRows16": [$rowsJson],
              "sfxPreset": {
                "wave": "triangle",
                "freqStart": 520,
                "freqEnd": 1040,
                "durationMs": 250
              },
              "estimatedBytes": 12288
            }
        """.trimIndent()

        val asset = GeminiAiService.parseProceduralAssetJson(rawJson, "storm lantern")

        assertEquals("Storm Lantern Relic", asset.assetName)
        assertEquals("sprite_16x16", asset.category)
        assertEquals(4, asset.paletteHex.size)
        assertEquals("#38BDF8", asset.paletteHex[0])
        assertEquals("#FBBF24", asset.paletteHex[2])
        assertEquals(16, asset.spriteRows16.size)
        assertEquals(256, asset.pixelGrid16.size)
        assertTrue(asset.pixelGrid16.all { it in 0..4 })
        assertEquals("triangle", asset.sfxSpec.wave)
        assertEquals(520f, asset.sfxSpec.freqStart, 0.01f)
        assertEquals(1040f, asset.sfxSpec.freqEnd, 0.01f)
        assertEquals(0.25f, asset.sfxSpec.durationSec, 0.001f)
        assertEquals(12288, asset.estimatedBytes)
    }
}
