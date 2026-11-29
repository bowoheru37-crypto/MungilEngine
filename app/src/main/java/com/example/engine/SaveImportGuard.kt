package com.example.engine

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

data class SaveImportInspection(
    val accepted: Boolean,
    val reason: String,
    val version: String
)

/**
 * Bounded, side-effect-free inspection for imported save JSON.
 * This is deliberately stricter than the legacy decoder: imported content is
 * data only and must never be treated as executable instructions.
 */
object SaveImportGuard {
    const val MAX_IMPORT_BYTES = 64 * 1024
    const val MAX_WORLD_ID_LIST = 256
    private val supportedVersion = Regex("^(6|7)\\.\\d+\\.\\d+$")
    private val idLists = listOf(
        "collectedShards",
        "collectedCoins",
        "activeSwitches",
        "defeatedEnemies"
    )

    fun inspect(rawJson: String): SaveImportInspection {
        if (rawJson.toByteArray(Charsets.UTF_8).size > MAX_IMPORT_BYTES) {
            return rejected("Save JSON exceeds the 64 KB import limit.")
        }

        val root = runCatching { Json.parseToJsonElement(rawJson).jsonObject }.getOrNull()
            ?: return rejected("Save JSON must be a valid object.")
        val versionElement = root["version"]
        val version = if (versionElement == null) {
            "6.1.0"
        } else {
            runCatching { versionElement.jsonPrimitive.content }.getOrNull()
                ?: return rejected("version must be a string.")
        }

        if (!supportedVersion.matches(version)) {
            return rejected("Unsupported save version: $version")
        }

        val slotId = runCatching { root["slotId"]?.jsonPrimitive?.content }.getOrNull()
        if (slotId != null && slotId !in setOf("auto", "1", "2", "3")) {
            return rejected("Save slot identifier is invalid.")
        }
        val title = runCatching { root["gameTitle"]?.jsonPrimitive?.content }.getOrNull()
        if (title != null && title.length > 128) {
            return rejected("Game title exceeds the 128 character limit.")
        }

        val worldElement = root["worldState"]
        if (worldElement != null && worldElement !is kotlinx.serialization.json.JsonNull) {
            val world = runCatching { worldElement.jsonObject }.getOrNull()
                ?: return rejected("worldState must be an object.")
            for (field in idLists) {
                val element = world[field] ?: continue
                val values = runCatching { element.jsonArray }.getOrNull()
                    ?: return rejected("$field must be an array.")
                if (values.size > MAX_WORLD_ID_LIST) {
                    return rejected("$field exceeds the $MAX_WORLD_ID_LIST item limit.")
                }
                if (values.any { item ->
                        val id = runCatching { item.jsonPrimitive.intOrNull }.getOrNull()
                        id == null || id !in 0..1_000_000
                    }) {
                    return rejected("$field contains an invalid identifier.")
                }
            }

            val genre = runCatching { world["genreId"]?.jsonPrimitive?.content }.getOrNull()
            if (genre != null && genre.length > 48) {
                return rejected("worldState.genreId is too long.")
            }
            val coordinates = listOf("playerX", "playerY", "time")
            for (field in coordinates) {
                val element = world[field] ?: continue
                val number = runCatching { element.jsonPrimitive.content.toFloatOrNull() }.getOrNull()
                if (number == null || !number.isFinite() || kotlin.math.abs(number) > 1_000_000f || (field == "time" && number < 0f)) {
                    return rejected("worldState.$field is outside the safe numeric range.")
                }
            }
            val facing = runCatching { world["facing"]?.jsonPrimitive?.intOrNull }.getOrNull()
            if (facing != null && facing !in -1..1) {
                return rejected("worldState.facing is invalid.")
            }
            val vnStep = runCatching { world["vnStep"]?.jsonPrimitive?.intOrNull }.getOrNull()
            if (vnStep != null && vnStep !in 0..10_000) {
                return rejected("worldState.vnStep is outside the safe range.")
            }
        }

        return SaveImportInspection(true, "Save JSON passed bounded structural checks.", version)
    }

    private fun rejected(reason: String) =
        SaveImportInspection(false, reason, "unknown")
}
