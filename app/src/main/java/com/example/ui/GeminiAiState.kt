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
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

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

data class GeminiScriptResult(
    val scriptTitle: String,
    val summary: String,
    val bytecodeSource: String,
    val compiled: CompiledBytecode,
    val vmResult: BytecodeVmResult?,
    val eventRules: List<EventRuleSpec>,
    val fsmDsl: String
)

sealed interface GeminiScriptUiState {
    data object Idle : GeminiScriptUiState
    data object Loading : GeminiScriptUiState
    data class Streaming(val previewText: String) : GeminiScriptUiState
    data class Success(val result: GeminiScriptResult) : GeminiScriptUiState
    data class Error(val message: String) : GeminiScriptUiState
}

data class GeminiProceduralAssetResult(
    val assetId: String,
    val assetName: String,
    val category: String,
    val description: String,
    val paletteHex: List<String>,
    val spriteRows16: List<String>,
    val pixelGrid16: List<Int>,
    val sfxSpec: GeneratedSfxSpec,
    val estimatedBytes: Int
)

sealed interface GeminiProceduralAssetUiState {
    data object Idle : GeminiProceduralAssetUiState
    data object Loading : GeminiProceduralAssetUiState
    data class Streaming(val previewText: String) : GeminiProceduralAssetUiState
    data class Success(val result: GeminiProceduralAssetResult) : GeminiProceduralAssetUiState
    data class Error(val message: String) : GeminiProceduralAssetUiState
}

sealed interface GeminiImageUiState {
    data object Idle : GeminiImageUiState
    data object Loading : GeminiImageUiState
    data class Success(val bitmap: Bitmap, val prompt: String) : GeminiImageUiState
    data class Error(val message: String) : GeminiImageUiState
}

interface GeminiAiGateway {
    suspend fun streamChatTurn(
        historyTurns: List<GeminiChatTurn>,
        userMessage: String,
        onChunk: (String) -> Unit
    ): String

    suspend fun generateStructuredBlueprint(
        conceptPrompt: String,
        activeMungilModuleId: String
    ): GeminiBlueprintResult

    suspend fun generateGameScript(
        prompt: String,
        targetGenre: String,
        onChunk: (String) -> Unit = {}
    ): GeminiScriptResult

    suspend fun generateProceduralAsset(
        prompt: String,
        styleId: ArtStyleId,
        onChunk: (String) -> Unit = {}
    ): GeminiProceduralAssetResult

    suspend fun generateConceptArt(promptText: String): Bitmap?
}

class GeminiAiService : GeminiAiGateway {
    private val assistantSystemInstruction: Content by lazy {
        content {
            text(
                "You are the Mungil Engine AI Studio Architect for mobile 2D, 2.5D, pseudo-3D, and Island Survival games. " +
                    "Give concise, accurate game design, bytecode script logic, procedural sprite/audio specs, " +
                    "and Kotlin/Compose optimization guidance tailored to Mungil Engine."
            )
        }
    }

    private val blueprintSchema: Schema by lazy {
        Schema.obj(
            properties = mapOf(
                "title" to Schema.string(description = "Catchy game title (3-6 words)"),
                "tagline" to Schema.string(description = "1-sentence elevator pitch"),
                "genreId" to Schema.enumeration(
                    values = listOf("platformer", "rpg", "shooter", "racing", "tower_defense", "puzzle", "survival"),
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

    private val scriptSchema: Schema by lazy {
        Schema.obj(
            properties = mapOf(
                "scriptTitle" to Schema.string(description = "Short script title (2-5 words)"),
                "summary" to Schema.string(description = "1-2 sentences describing what the script executes"),
                "bytecodeLines" to Schema.array(
                    items = Schema.string(),
                    description = "4 to 10 Mungil 16-bit VM instructions using ONLY opcodes: SET <0..255>, ADD <0..255>, SUB <0..255>, SPAWN <0..64>, SAY <0..255>, NOP, and ending with END"
                ),
                "eventRules" to Schema.array(
                    items = Schema.obj(
                        properties = mapOf(
                            "condition" to Schema.enumeration(
                                values = listOf("shard_collect", "enemy_defeated", "switch_activated"),
                                description = "Trigger condition"
                            ),
                            "action" to Schema.enumeration(
                                values = listOf("score_100", "heal_10", "bonus_coin"),
                                description = "Action to execute when condition fires"
                            )
                        )
                    ),
                    description = "1 to 3 reactive WHEN -> THEN event sheet rules"
                ),
                "fsmDsl" to Schema.string(
                    description = "Concise declarative Mungil FSM transition lines (e.g. IDLE -> RUN [move], RUN -> ATTACK [strike], ATTACK -> IDLE [recover])"
                )
            )
        )
    }

    private val proceduralAssetSchema: Schema by lazy {
        Schema.obj(
            properties = mapOf(
                "assetName" to Schema.string(description = "Concise asset name (2-4 words)"),
                "category" to Schema.enumeration(
                    values = listOf("sprite_16x16", "prop_icon", "tile_pattern", "audio_sfx"),
                    description = "Asset category"
                ),
                "description" to Schema.string(description = "Short visual and audio description"),
                "paletteHex" to Schema.array(
                    items = Schema.string(),
                    description = "Exactly 4 vibrant #RRGGBB hex colors used by indices 1, 2, 3, 4"
                ),
                "spriteRows16" to Schema.array(
                    items = Schema.string(),
                    description = "Exactly 16 rows, each 16 characters long, using '.' for transparent and '1','2','3','4' for palette colors"
                ),
                "sfxPreset" to Schema.obj(
                    properties = mapOf(
                        "wave" to Schema.enumeration(
                            values = listOf("sine", "square", "saw", "triangle", "noise"),
                            description = "Oscillator waveform"
                        ),
                        "freqStart" to Schema.integer(description = "Start frequency in Hz (100 to 1800)"),
                        "freqEnd" to Schema.integer(description = "End frequency in Hz (80 to 2000)"),
                        "durationMs" to Schema.integer(description = "Duration in milliseconds (80 to 700)")
                    )
                ),
                "estimatedBytes" to Schema.integer(description = "Memory footprint estimate in bytes (1024 to 65536)")
            ),
            optionalProperties = listOf("estimatedBytes")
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

    private fun createJsonModel(
        modelName: String,
        level: ThinkingLevel,
        schema: Schema,
        maxTokens: Int = 4096
    ): GenerativeModel = Firebase.ai.generativeModel(
        modelName = modelName,
        generationConfig = generationConfig {
            responseMimeType = "application/json"
            responseSchema = schema
            maxOutputTokens = maxTokens
            thinkingConfig = thinkingConfig {
                thinkingLevel = level
            }
        },
        systemInstruction = assistantSystemInstruction
    )

    private val primaryBlueprintModel: GenerativeModel by lazy {
        createJsonModel("gemini-4-hydrogen", ThinkingLevel.LOW, blueprintSchema)
    }

    private val fallbackBlueprintModel: GenerativeModel by lazy {
        createJsonModel("gemini-3.5-flash-lite", ThinkingLevel.MINIMAL, blueprintSchema)
    }

    private val primaryScriptModel: GenerativeModel by lazy {
        createJsonModel("gemini-4-hydrogen", ThinkingLevel.LOW, scriptSchema)
    }

    private val fallbackScriptModel: GenerativeModel by lazy {
        createJsonModel("gemini-3.5-flash-lite", ThinkingLevel.MINIMAL, scriptSchema)
    }

    private val primaryAssetModel: GenerativeModel by lazy {
        createJsonModel("gemini-4-hydrogen", ThinkingLevel.LOW, proceduralAssetSchema)
    }

    private val fallbackAssetModel: GenerativeModel by lazy {
        createJsonModel("gemini-3.5-flash-lite", ThinkingLevel.MINIMAL, proceduralAssetSchema)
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

    private suspend fun <T> runWithFallback(
        primary: GenerativeModel,
        fallback: GenerativeModel,
        block: suspend (GenerativeModel) -> T
    ): T {
        try {
            return withTimeout(PRIMARY_TIMEOUT_MS) { block(primary) }
        } catch (e: TimeoutCancellationException) {
            currentCoroutineContext().ensureActive()
            Log.w(TAG, "Primary model timed out after ${PRIMARY_TIMEOUT_MS}ms; falling back", e)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (!isTransientAiFailure(e)) {
                throw e
            }
            Log.w(TAG, "Primary model hit transient error; falling back", e)
        }
        return withTimeout(FALLBACK_TIMEOUT_MS) { block(fallback) }
    }

    override suspend fun streamChatTurn(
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

    override suspend fun generateStructuredBlueprint(
        conceptPrompt: String,
        activeMungilModuleId: String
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

        val obj = Json.parseToJsonElement(jsonString).jsonObject
        val title = obj.str("title", "Gemini Quest").take(64).ifBlank { "Gemini Quest" }
        val tagline = obj.str("tagline", conceptPrompt).take(200)
        val genreId = obj.str("genreId", "platformer")
        val styleIdStr = obj.str("styleId", ArtStyleId.PIXEL.id)
        val renderLabel = obj.str("renderMode", RenderMode.MODE_2_5D.label)
        val physicsLabel = obj.str("physicsMode", PhysicsMode.ARCADE.label)
        val weatherLabel = obj.str("weather", WeatherKind.CERAH.label)

        val questsArr = obj["levelQuests"]?.jsonArray
        val quests = if (questsArr != null && questsArr.isNotEmpty()) {
            questsArr.mapNotNull { it.jsonPrimitive.contentOrNull }.ifEmpty {
                listOf("Explore Chapter 1", "Unlock Storm Gate", "Defeat Final Boss")
            }
        } else {
            listOf("Explore Chapter 1", "Unlock Storm Gate", "Defeat Final Boss")
        }

        val tipsArr = obj["designTips"]?.jsonArray
        val tips = tipsArr?.mapNotNull { it.jsonPrimitive.contentOrNull } ?: emptyList()

        val baseBlueprint = MeshAndBlueprintGenerators.generateCompleteGameBlueprint(
            seed = (title.hashCode() and 0xFFFF).coerceAtLeast(101),
            prompt = "$title: $tagline",
            activeModuleId = activeMungilModuleId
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

    override suspend fun generateGameScript(
        prompt: String,
        targetGenre: String,
        onChunk: (String) -> Unit
    ): GeminiScriptResult {
        val fullPrompt = "Generate Mungil Engine script logic for genre '$targetGenre'. Goal: $prompt"
        val jsonString = runWithFallback(primaryScriptModel, fallbackScriptModel) { model ->
            val buffer = StringBuilder()
            model.generateContentStream(fullPrompt).collect { chunk ->
                val delta = chunk.text
                if (!delta.isNullOrEmpty()) {
                    buffer.append(delta)
                    onChunk(buffer.toString())
                }
            }
            buffer.toString()
        }
        require(jsonString.isNotBlank()) { "Gemini returned an empty game script response." }
        return parseGameScriptJson(jsonString)
    }

    override suspend fun generateProceduralAsset(
        prompt: String,
        styleId: ArtStyleId,
        onChunk: (String) -> Unit
    ): GeminiProceduralAssetResult {
        val fullPrompt = "Generate a 16x16 procedural pixel sprite and matching procedural SFX synth spec in style '${styleId.id}' for: $prompt"
        val jsonString = runWithFallback(primaryAssetModel, fallbackAssetModel) { model ->
            val buffer = StringBuilder()
            model.generateContentStream(fullPrompt).collect { chunk ->
                val delta = chunk.text
                if (!delta.isNullOrEmpty()) {
                    buffer.append(delta)
                    onChunk(buffer.toString())
                }
            }
            buffer.toString()
        }
        require(jsonString.isNotBlank()) { "Gemini returned an empty procedural asset response." }
        return parseProceduralAssetJson(jsonString, prompt)
    }

    override suspend fun generateConceptArt(promptText: String): Bitmap? {
        return withTimeout(IMAGE_TIMEOUT_MS) {
            val response = imageModel.generateContent(promptText)
            val imagePart = response.candidates.firstOrNull()
                ?.content?.parts?.filterIsInstance<ImagePart>()
                ?.firstOrNull()
            imagePart?.image
        }
    }

    companion object {
        private val VALID_BYTECODE_OPCODES = setOf("NOP", "SET", "ADD", "SUB", "SPAWN", "SAY", "END")
        private val HEX_COLOR_REGEX = Regex("^#[0-9A-Fa-f]{6}$")

        private fun JsonObject.str(key: String, default: String = ""): String =
            this[key]?.jsonPrimitive?.contentOrNull ?: default

        private fun JsonObject.intVal(key: String, default: Int): Int =
            this[key]?.jsonPrimitive?.intOrNull ?: default

        fun parseGameScriptJson(jsonString: String): GeminiScriptResult {
            val obj = Json.parseToJsonElement(jsonString).jsonObject
            val title = obj.str("scriptTitle", "Generated Script").take(64).ifBlank { "Generated Script" }
            val summary = obj.str("summary", "Generated Mungil VM & Event Sheet logic.").take(240)

            val linesArr = obj["bytecodeLines"]?.jsonArray
            val rawLines = mutableListOf<String>()
            if (linesArr != null) {
                for (elem in linesArr) {
                    val sanitized = sanitizeBytecodeLine(elem.jsonPrimitive.contentOrNull.orEmpty())
                    if (sanitized != null) rawLines += sanitized
                }
            }
            if (rawLines.isEmpty()) {
                rawLines += "SET 10"
                rawLines += "SPAWN 1"
            }
            if (rawLines.last() != "END") {
                rawLines += "END"
            }
            val bytecodeSource = rawLines.take(BytecodeVm.MAX_PROGRAM_WORDS).joinToString("\n")
            val compiled = BytecodeVm.compileBytecode(bytecodeSource)
            val vmResult = if (compiled.errors.isEmpty() && compiled.instructions.isNotEmpty()) {
                BytecodeVm.runBytecodeVm(compiled.instructions)
            } else {
                null
            }

            val rulesArr = obj["eventRules"]?.jsonArray
            val rawRules = mutableListOf<EventRuleSpec>()
            val usedIds = mutableListOf<String>()
            if (rulesArr != null) {
                for (elem in rulesArr.take(8)) {
                    val ruleObj = elem as? JsonObject ?: continue
                    val cond = ruleObj.str("condition", "shard_collect").trim().take(48)
                    val act = ruleObj.str("action", "score_100").trim().take(48)
                    if (cond.isNotBlank() && act.isNotBlank()) {
                        val id = ProjectDataBounds.createUniqueId("ai_rule", usedIds)
                        usedIds += id
                        rawRules += EventRuleSpec(id = id, condition = cond, action = act, enabled = true)
                    }
                }
            }
            val normalizedRules = ProjectDataBounds.normalizeEventRules(rawRules)
            val fsmDsl = obj.str("fsmDsl", "IDLE -> ACTIVE [trigger]").trim().take(600)

            return GeminiScriptResult(
                scriptTitle = title,
                summary = summary,
                bytecodeSource = bytecodeSource,
                compiled = compiled,
                vmResult = vmResult,
                eventRules = normalizedRules,
                fsmDsl = fsmDsl
            )
        }

        private fun sanitizeBytecodeLine(line: String): String? {
            val parts = line.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
            if (parts.isEmpty()) return null
            val op = parts[0].uppercase()
            if (op !in VALID_BYTECODE_OPCODES) return null
            return if (op == "NOP" || op == "END") {
                op
            } else {
                val operand = parts.getOrNull(1)?.toIntOrNull()?.coerceIn(0, 4095) ?: 1
                "$op $operand"
            }
        }

        fun parseProceduralAssetJson(jsonString: String, promptSeed: String): GeminiProceduralAssetResult {
            val obj = Json.parseToJsonElement(jsonString).jsonObject
            val assetName = obj.str("assetName", "Generated Asset").take(64).ifBlank { "Generated Asset" }
            val category = obj.str("category", "sprite_16x16").take(32)
            val description = obj.str("description", promptSeed).take(200)

            val defaultPalette = listOf("#38BDF8", "#34D399", "#FBBF24", "#F43F5E")
            val palArr = obj["paletteHex"]?.jsonArray
            val palette = (0 until 4).map { idx ->
                val raw = palArr?.getOrNull(idx)?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                if (HEX_COLOR_REGEX.matches(raw)) raw.uppercase() else defaultPalette[idx]
            }

            val rowsArr = obj["spriteRows16"]?.jsonArray
            val sanitizedRows = (0 until 16).map { r ->
                val rawRow = rowsArr?.getOrNull(r)?.jsonPrimitive?.contentOrNull.orEmpty()
                buildString(16) {
                    for (c in 0 until 16) {
                        val ch = if (c < rawRow.length) rawRow[c] else '.'
                        append(if (ch in '1'..'4') ch else '.')
                    }
                }
            }
            val pixelGrid16 = buildList(256) {
                sanitizedRows.forEach { row ->
                    row.forEach { ch ->
                        add(if (ch in '1'..'4') (ch - '0') else 0)
                    }
                }
            }

            val sfxObj = obj["sfxPreset"] as? JsonObject
            val wave = sfxObj?.str("wave", "triangle")?.lowercase()
                ?.takeIf { it in setOf("sine", "square", "saw", "triangle", "noise") } ?: "triangle"
            val freqStart = (sfxObj?.intVal("freqStart", 440) ?: 440).coerceIn(80, 2000).toFloat()
            val freqEnd = (sfxObj?.intVal("freqEnd", 880) ?: 880).coerceIn(60, 2200).toFloat()
            val durationSec = ((sfxObj?.intVal("durationMs", 220) ?: 220).coerceIn(80, 700)) / 1000f
            val seed = (assetName.hashCode() and 0xFFFF).coerceAtLeast(101)
            val sfxSpec = GeneratedSfxSpec(
                seed = seed,
                name = "$assetName SFX",
                preset = category,
                wave = wave,
                freqStart = freqStart,
                freqEnd = freqEnd,
                durationSec = durationSec,
                volume = 0.72f
            )

            val estimatedBytes = obj.intVal("estimatedBytes", 16_384).coerceIn(1024, 131_072)
            val slug = assetName.lowercase().replace(Regex("[^a-z0-9]+"), "_").trim('_').take(32).ifBlank { "asset" }
            val assetId = "ai_${slug}_${seed}"

            return GeminiProceduralAssetResult(
                assetId = assetId,
                assetName = assetName,
                category = category,
                description = description,
                paletteHex = palette,
                spriteRows16 = sanitizedRows,
                pixelGrid16 = pixelGrid16,
                sfxSpec = sfxSpec,
                estimatedBytes = estimatedBytes
            )
        }
    }
}
