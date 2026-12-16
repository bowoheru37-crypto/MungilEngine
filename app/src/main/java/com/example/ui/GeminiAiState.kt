package com.example.ui

import android.graphics.Bitmap
import android.util.Log
import ai.mungil.engine.*
import com.google.firebase.Firebase
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.Content
import com.google.firebase.ai.type.ImagePart
import com.google.firebase.ai.type.QuotaExceededException
import com.google.firebase.ai.type.RequestTimeoutException
import com.google.firebase.ai.type.ResponseModality
import com.google.firebase.ai.type.Schema
import com.google.firebase.ai.type.ServerException
import com.google.firebase.ai.type.ThinkingLevel
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import com.google.firebase.ai.type.thinkingConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withTimeout
import org.json.JSONObject

private const val TAG = "GeminiAiService"
private const val PRIMARY_TIMEOUT_MS = 25_000L
private const val FALLBACK_TIMEOUT_MS = 35_000L
private const val IMAGE_TIMEOUT_MS = 60_000L

private val TRANSIENT_HTTP_STATUS_REGEX = Regex("\\b(?:429|503|504)\\b")
private val NON_TRANSIENT_HTTP_STATUS_REGEX = Regex("\\b(?:400|401|403)\\b")
private val TRANSIENT_SERVER_ERROR_PHRASES = listOf(
    "unavailable",
    "overloaded",
    "high demand",
    "resource exhausted",
    "resource_exhausted",
    "quota",
    "rate limit",
    "too many requests",
    "deadline exceeded"
)

sealed interface GeminiChatUiState {
    data object Idle : GeminiChatUiState
    data object Loading : GeminiChatUiState
    data class Streaming(val text: String) : GeminiChatUiState
    data class Success(val text: String) : GeminiChatUiState
    data class Error(val message: String) : GeminiChatUiState
}

data class GeminiChatTurn(
    val isUser: Boolean,
    val text: String
)

data class GeminiBlueprintResult(
    val title: String,
    val tagline: String,
    val genreId: String,
    val styleId: String,
    val renderMode: String,
    val physicsMode: String,
    val weather: String,
    val levelQuests: List<String>,
    val designTips: List<String>,
    val blueprint: GeneratedGameBlueprintSpec
)

sealed interface GeminiBlueprintUiState {
    data object Idle : GeminiBlueprintUiState
    data object Loading : GeminiBlueprintUiState
    data class Success(val result: GeminiBlueprintResult) : GeminiBlueprintUiState
    data class Error(val message: String) : GeminiBlueprintUiState
}

sealed interface GeminiImageUiState {
    data object Idle : GeminiImageUiState
    data object Loading : GeminiImageUiState
    data class Success(val bitmap: Bitmap, val prompt: String) : GeminiImageUiState
    data class Error(val message: String) : GeminiImageUiState
}

class GeminiAiService {
    private val assistantSystemInstruction: Content by lazy {
        content {
            text(
                "You are the Mungil Engine AI Studio Architect for mobile 2D, 2.5D, pseudo-3D, and Island Survival games. " +
                    "Give concise, accurate game design, Kotlin/Compose optimization, and gameplay guidance tailored to Mungil Engine."
            )
        }
    }

    private val blueprintSchema: Schema by lazy {
        Schema.obj(
            properties = mapOf(
                "title" to Schema.string(description = "Catchy game title (3-6 words)"),
                "tagline" to Schema.string(description = "1-sentence elevator pitch"),
                "genreId" to Schema.enumeration(
                    values = listOf("platformer", "rpg", "shooter", "runner", "tower_defense", "puzzle", "survival"),
                    description = "Best matching Mungil Engine genre ID"
                ),
                "styleId" to Schema.enumeration(
                    values = ArtStyleId.entries.map { it.id },
                    description = "Visual art style ID"
                ),
                "renderMode" to Schema.enumeration(
                    values = listOf("2D", "2.5D", "3D-Stack"),
                    description = "Rendering dimension"
                ),
                "physicsMode" to Schema.enumeration(
                    values = listOf("Arcade", "Realistic", "Zero-G"),
                    description = "Physics preset"
                ),
                "weather" to Schema.enumeration(
                    values = listOf("Cerah", "Hujan", "Salju"),
                    description = "Atmospheric weather"
                ),
                "levelQuests" to Schema.array(
                    items = Schema.string(),
                    description = "Exactly 3 chapter or island quest objectives"
                ),
                "designTips" to Schema.array(
                    items = Schema.string(),
                    description = "2-3 concise performance and gameplay tuning tips"
                )
            ),
            optionalProperties = listOf("designTips")
        )
    }

    private fun createChatModel(modelName: String, level: ThinkingLevel): GenerativeModel =
        Firebase.ai.generativeModel(
            modelName = modelName,
            generationConfig = generationConfig {
                thinkingConfig = thinkingConfig {
                    thinkingLevel = level
                }
            },
            systemInstruction = assistantSystemInstruction
        )

    private val primaryChatModel: GenerativeModel by lazy {
        createChatModel("gemini-4-hydrogen", ThinkingLevel.LOW)
    }

    private val fallbackChatModel: GenerativeModel by lazy {
        createChatModel("gemini-3.5-flash-lite", ThinkingLevel.MINIMAL)
    }

    private fun createBlueprintConfig(level: ThinkingLevel) = generationConfig {
        responseMimeType = "application/json"
        responseSchema = blueprintSchema
        maxOutputTokens = 4096
        thinkingConfig = thinkingConfig {
            thinkingLevel = level
        }
    }

    private val primaryBlueprintModel: GenerativeModel by lazy {
        Firebase.ai.generativeModel(
            modelName = "gemini-4-hydrogen",
            generationConfig = createBlueprintConfig(ThinkingLevel.LOW),
            systemInstruction = assistantSystemInstruction
        )
    }

    private val fallbackBlueprintModel: GenerativeModel by lazy {
        Firebase.ai.generativeModel(
            modelName = "gemini-3.5-flash-lite",
            generationConfig = createBlueprintConfig(ThinkingLevel.MINIMAL),
            systemInstruction = assistantSystemInstruction
        )
    }

    private val imageModel: GenerativeModel by lazy {
        Firebase.ai.generativeModel(
            modelName = "gemini-nano-banana-2.1",
            generationConfig = generationConfig {
                responseModalities = listOf(ResponseModality.IMAGE)
            }
        )
    }

    private fun isTransientAiFailure(e: Exception): Boolean {
        if (e is RequestTimeoutException || e is QuotaExceededException) {
            return true
        }
        if (e is ServerException) {
            val message = e.message.orEmpty().lowercase()
            if ("app check" in message || NON_TRANSIENT_HTTP_STATUS_REGEX.containsMatchIn(message)) {
                return false
            }
            return TRANSIENT_HTTP_STATUS_REGEX.containsMatchIn(message) ||
                TRANSIENT_SERVER_ERROR_PHRASES.any { phrase -> phrase in message }
        }
        return false
    }

    suspend fun <T> runWithFallback(
        primary: GenerativeModel = primaryChatModel,
        fallback: GenerativeModel = fallbackChatModel,
        block: suspend (GenerativeModel) -> T
    ): T {
        try {
            return withTimeout(PRIMARY_TIMEOUT_MS) { block(primary) }
        } catch (e: TimeoutCancellationException) {
            currentCoroutineContext().ensureActive()
            Log.w(TAG, "Primary model timed out after ${PRIMARY_TIMEOUT_MS}ms; failing over", e)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (!isTransientAiFailure(e)) {
                throw e
            }
            Log.w(TAG, "Primary model hit transient error; failing over", e)
        }
        return withTimeout(FALLBACK_TIMEOUT_MS) { block(fallback) }
    }

    suspend fun streamChatTurn(
        historyTurns: List<GeminiChatTurn>,
        userMessage: String,
        onChunk: (String) -> Unit
    ): String {
        val sdkHistory = historyTurns.takeLast(12).map { turn ->
            content(if (turn.isUser) "user" else "model") { text(turn.text) }
        }
        return runWithFallback(primaryChatModel, fallbackChatModel) { model ->
            val chat = model.startChat(history = sdkHistory)
            val accumulated = StringBuilder()
            chat.sendMessageStream(userMessage).collect { chunk ->
                val delta = chunk.text
                if (!delta.isNullOrEmpty()) {
                    accumulated.append(delta)
                    onChunk(accumulated.toString())
                }
            }
            accumulated.toString()
        }
    }

    suspend fun generateStructuredBlueprint(
        conceptPrompt: String,
        activeGitHubRepoId: String
    ): GeminiBlueprintResult {
        val prompt = "Design a playable Mungil Engine game blueprint for: $conceptPrompt"
        val jsonString = runWithFallback(primaryBlueprintModel, fallbackBlueprintModel) { model ->
            val buffer = StringBuilder()
            model.generateContentStream(prompt).collect { chunk ->
                val delta = chunk.text
                if (!delta.isNullOrEmpty()) {
                    buffer.append(delta)
                }
            }
            buffer.toString()
        }
        require(jsonString.isNotBlank()) { "Gemini returned an empty blueprint response." }

        val obj = JSONObject(jsonString)
        val title = obj.optString("title", "Gemini Quest").take(64).ifBlank { "Gemini Quest" }
        val tagline = obj.optString("tagline", conceptPrompt).take(200)
        val genreId = obj.optString("genreId", "platformer")
        val styleIdStr = obj.optString("styleId", ArtStyleId.PIXEL.id)
        val renderLabel = obj.optString("renderMode", RenderMode.MODE_2_5D.label)
        val physicsLabel = obj.optString("physicsMode", PhysicsMode.ARCADE.label)
        val weatherLabel = obj.optString("weather", WeatherKind.CERAH.label)

        val questsArr = obj.optJSONArray("levelQuests")
        val quests = if (questsArr != null && questsArr.length() > 0) {
            (0 until questsArr.length()).map { questsArr.getString(it) }
        } else {
            listOf("Explore Chapter 1", "Unlock Storm Gate", "Defeat Final Boss")
        }

        val tipsArr = obj.optJSONArray("designTips")
        val tips = if (tipsArr != null) {
            (0 until tipsArr.length()).map { tipsArr.getString(it) }
        } else emptyList()

        val baseBlueprint = MeshAndBlueprintGenerators.generateCompleteGameBlueprint(
            seed = (title.hashCode() and 0xFFFF).coerceAtLeast(101),
            prompt = "$title: $tagline",
            activeRepoId = activeGitHubRepoId
        )
        val resolvedBlueprint = baseBlueprint.copy(
            title = title,
            genreId = genreId,
            styleId = ArtStyleId.fromId(styleIdStr),
            renderMode = RenderMode.entries.find { it.label == renderLabel } ?: baseBlueprint.renderMode,
            physicsMode = PhysicsMode.entries.find { it.label == physicsLabel } ?: baseBlueprint.physicsMode,
            weather = WeatherKind.entries.find { it.label == weatherLabel } ?: baseBlueprint.weather,
            levelQuests = quests
        )

        return GeminiBlueprintResult(
            title = title,
            tagline = tagline,
            genreId = genreId,
            styleId = styleIdStr,
            renderMode = resolvedBlueprint.renderMode.label,
            physicsMode = resolvedBlueprint.physicsMode.label,
            weather = resolvedBlueprint.weather.label,
            levelQuests = quests,
            designTips = tips,
            blueprint = resolvedBlueprint
        )
    }

    suspend fun generateConceptArt(promptText: String): Bitmap? {
        return withTimeout(IMAGE_TIMEOUT_MS) {
            val response = imageModel.generateContent(promptText)
            val imagePart = response.candidates.firstOrNull()
                ?.content?.parts?.filterIsInstance<ImagePart>()
                ?.firstOrNull()
            imagePart?.image
        }
    }
}
