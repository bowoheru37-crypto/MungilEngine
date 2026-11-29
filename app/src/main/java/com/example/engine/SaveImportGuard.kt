package com.example.engine

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull

data class SaveImportInspection(
    val accepted: Boolean,
    val reason: String,
    val version: String
)

/**
 * Bounded, side-effect-free inspection for imported save JSON.
 * Imported content is data only and must never be treated as executable instructions.
 */
object SaveImportGuard {
    const val MAX_IMPORT_BYTES = 64 * 1024
    const val MAX_WORLD_ID_LIST = 256\n    const val MAX_JSON_NESTING_DEPTH = 32
    private val supportedVersion = Regex("^(6|7)\\.\\d+\\.\\d+$")
    private val parser = Json {
        isLenient = false
        allowSpecialFloatingPointValues = false
    }
    private val idLists = listOf(
        "collectedShards",
        "collectedCoins",
        "activeSwitches",
        "defeatedEnemies"
    )

    fun inspect(rawJson: String): SaveImportInspection {
        if (rawJson.length > MAX_IMPORT_BYTES ||
            rawJson.toByteArray(Charsets.UTF_8).size > MAX_IMPORT_BYTES
        ) {
            return rejected("Save JSON exceeds the 64 KB import limit.")
        }

        if (!hasSafeNestingDepth(rawJson, MAX_JSON_NESTING_DEPTH)) {\n            return rejected("Save JSON nesting exceeds the safe limit.")\n        }\n\n        val root = runCatching { parser.parseToJsonElement(rawJson) as? JsonObject }.getOrNull()
            ?: return rejected("Save JSON must be a valid object.")

        val versionElement = root["version"]
        val version = if (versionElement == null) {
            "6.1.0"
        } else {
            val primitive = versionElement as? JsonPrimitive
                ?: return rejected("version must be a string.")
            if (!primitive.isString) return rejected("version must be a string.")
            primitive.content
        }
        if (!supportedVersion.matches(version)) {
            return rejected("Unsupported save version: $version")
        }

        root["slotId"]?.let { element ->
            val primitive = element as? JsonPrimitive
                ?: return rejected("Save slot identifier must be a string.")
            if (!primitive.isString || primitive.content !in setOf("auto", "1", "2", "3")) {
                return rejected("Save slot identifier is invalid.")
            }
        }

        root["gameTitle"]?.let { element ->
            val primitive = element as? JsonPrimitive
                ?: return rejected("Game title must be a string.")
            if (!primitive.isString) return rejected("Game title must be a string.")
            if (primitive.content.length > 128) {
                return rejected("Game title exceeds the 128 character limit.")
            }
        }

        val worldElement = root["worldState"]
        if (worldElement != null && worldElement !is JsonNull) {
            val world = worldElement as? JsonObject
                ?: return rejected("worldState must be an object.")

            for (field in idLists) {
                val element = world[field] ?: continue
                val values = (element as? kotlinx.serialization.json.JsonArray)
                    ?: return rejected("$field must be an array.")
                if (values.size > MAX_WORLD_ID_LIST) {
                    return rejected("$field exceeds the $MAX_WORLD_ID_LIST item limit.")
                }
                if (values.any { item ->
                        val primitive = item as? JsonPrimitive
                        primitive == null || primitive.isString ||
                            primitive.intOrNull?.let { it !in 0..1_000_000 } != false
                    }) {
                    return rejected("$field contains an invalid identifier.")
                }
            }

            world["genreId"]?.let { element ->
                val primitive = element as? JsonPrimitive
                    ?: return rejected("worldState.genreId must be a string.")
                if (!primitive.isString) return rejected("worldState.genreId must be a string.")
                if (primitive.content.length > 48) {
                    return rejected("worldState.genreId is too long.")
                }
            }

            for (field in listOf("playerX", "playerY", "time")) {
                world[field]?.let { element ->
                    val primitive = element as? JsonPrimitive
                        ?: return rejected("worldState.$field must be a finite number.")
                    val number = if (primitive.isString) null else primitive.content.toDoubleOrNull()
                    if (number == null || !number.isFinite() || kotlin.math.abs(number) > 1_000_000.0 ||
                        (field == "time" && number < 0.0)
                    ) {
                        return rejected("worldState.$field is outside the safe numeric range.")
                    }
                }
            }

            world["facing"]?.let { element ->
                val primitive = element as? JsonPrimitive
                    ?: return rejected("worldState.facing must be an integer.")
                val facing = if (primitive.isString) null else primitive.intOrNull
                if (facing == null || facing !in -1..1) {
                    return rejected("worldState.facing is invalid.")
                }
            }

            world["vnStep"]?.let { element ->
                val primitive = element as? JsonPrimitive
                    ?: return rejected("worldState.vnStep must be an integer.")
                val vnStep = if (primitive.isString) null else primitive.intOrNull
                if (vnStep == null || vnStep !in 0..10_000) {
                    return rejected("worldState.vnStep is outside the safe range.")
                }
            }
        }

        return SaveImportInspection(true, "Save JSON passed bounded structural checks.", version)
    }

    private fun hasSafeNestingDepth(value: String, maximum: Int): Boolean {
        var depth = 0
        var inString = false
        var escaped = false
        for (character in value) {
            if (inString) {
                when {
                    escaped -> escaped = false
                    character == '\\\\' -> escaped = true
                    character == '"' -> inString = false
                }
                continue
            }
            when (character) {
                '"' -> inString = true
                '{', '[' -> {
                    depth++
                    if (depth > maximum) return false
                }
                '}', ']' -> {
                    depth--
                    if (depth < 0) return false
                }
            }
        }
        return !inString && !escaped && depth == 0
    }

    private fun rejected(reason: String) =
        SaveImportInspection(false, reason, "unknown")
}
