package com.example.engine

import kotlinx.coroutines.CancellationException
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.add
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

enum class HybridPlanSource { OFFLINE_TIER_0, OFFLINE_TIER_0_LM_STUDIO }

data class GamePlanEnhancement(
    val summary: String,
    val suggestions: List<String>
)

data class HybridGamePlanResult(
    val spec: GameSpec,
    val tasks: List<TaskNode>,
    val enhancement: GamePlanEnhancement? = null,
    val source: HybridPlanSource = HybridPlanSource.OFFLINE_TIER_0,
    val warning: String? = null
)

/**
 * Tier 0 remains authoritative. LM Studio can add a small, validated review
 * payload only after explicit opt-in; it cannot mutate the canonical GameSpec
 * or execute tools, code, exports, or file operations.
 */
class HybridGamePlanner(
    private val localAiCore: LocalAiCore = LocalAiCore()
) {
    private val json = Json { ignoreUnknownKeys = true }

    suspend fun createPlan(
        prompt: String,
        provider: StructuredAiProvider? = null,
        enableModelEnhancement: Boolean = false
    ): HybridGamePlanResult {
        val spec = localAiCore.parsePrompt(prompt)
        val tasks = localAiCore.plan(spec)
        if (!enableModelEnhancement || provider == null) {
            return HybridGamePlanResult(spec = spec, tasks = tasks)
        }

        val specPayload = buildJsonObject {
            put("title", spec.title)
            put("genre", spec.genre)
            put("platform", spec.platform)
            put("perspective", spec.perspective)
            put("visualStyle", spec.visualStyle)
            put("audioStyle", spec.audioStyle)
            put("performanceTier", spec.performanceTier)
            put("controls", buildJsonArray { spec.controls.forEach { add(it) } })
            put("mechanics", buildJsonArray { spec.mechanics.forEach { add(it) } })
            put("proposals", buildJsonArray { spec.proposals.forEach { add(it) } })
        }
        val schema = buildJsonObject {
            put("type", "object")
            put("properties", buildJsonObject {
                put("summary", buildJsonObject {
                    put("type", "string")
                    put("maxLength", 360)
                })
                put("suggestions", buildJsonObject {
                    put("type", "array")
                    put("items", buildJsonObject {
                        put("type", "string")
                        put("maxLength", 180)
                    })
                    put("maxItems", 3)
                })
            })
            put("required", buildJsonArray {
                add(JsonPrimitive("summary"))
                add(JsonPrimitive("suggestions"))
            })
            put("additionalProperties", JsonPrimitive(false))
        }
        val messages = listOf(
            LmStudioMessage(
                "system",
                "You are MUNGIL Engine's optional game-design reviewer. Do not rewrite or contradict the canonical game specification. Return only a concise summary and at most three practical suggestions. Do not return code, shell commands, tool calls, file operations, or provider instructions."
            ),
            LmStudioMessage(
                "user",
                "Review this canonical game specification and return only the required structured summary and suggestions: " +
                    json.encodeToString(JsonObject.serializer(), specPayload)
            )
        )

        return try {
            val raw = provider.completeStructured(
                messages = messages,
                schemaName = "mungil_game_enhancement",
                schema = schema,
                maxTokens = 192
            )
            val enhancement = validateEnhancement(raw)
                ?: return HybridGamePlanResult(
                    spec = spec,
                    tasks = tasks,
                    warning = "LM_STUDIO_INVALID_ENHANCEMENT"
                )
            HybridGamePlanResult(
                spec = spec,
                tasks = tasks,
                enhancement = enhancement,
                source = HybridPlanSource.OFFLINE_TIER_0_LM_STUDIO
            )
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            HybridGamePlanResult(
                spec = spec,
                tasks = tasks,
                warning = "LM_STUDIO_UNAVAILABLE"
            )
        }
    }

    private fun validateEnhancement(value: kotlinx.serialization.json.JsonElement): GamePlanEnhancement? {
        val obj = value as? JsonObject ?: return null
        val summary = (obj["summary"] as? JsonPrimitive)?.contentOrNull ?: return null
        val rawSuggestions = obj["suggestions"] as? JsonArray ?: return null
        if (summary.length > MAX_SUMMARY_CHARS || rawSuggestions.size > MAX_SUGGESTIONS) return null
        val suggestions = ArrayList<String>(rawSuggestions.size)
        for (item in rawSuggestions) {
            val suggestion = (item as? JsonPrimitive)?.contentOrNull ?: return null
            if (suggestion.length > MAX_SUGGESTION_CHARS) return null
            suggestions.add(suggestion)
        }
        return GamePlanEnhancement(summary, suggestions)
    }

    companion object {
        const val MAX_SUMMARY_CHARS = 360
        const val MAX_SUGGESTION_CHARS = 180
        const val MAX_SUGGESTIONS = 3
    }
}
