package com.example.engine

import kotlinx.coroutines.CancellationException

/**
 * Qolbu always builds its deterministic GameSpec first. The optional local
 * model can only provide advisory text; it cannot mutate files or run tools.
 */
data class QolbuAiAnswer(
    val spec: GameSpec,
    val advisory: String?,
    val source: String
)

class QolbuLocalAiBridge(
    private val deterministicCore: LocalAiCore = LocalAiCore(),
    private val localRuntime: LocalLlmRuntimeManager? = null
) {
    fun parseOffline(prompt: String, deviceTier: String = "eco"): QolbuAiAnswer =
        QolbuAiAnswer(
            spec = deterministicCore.parsePrompt(prompt, deviceTier),
            advisory = null,
            source = "LocalAiCore"
        )

    suspend fun assist(
        prompt: String,
        useLocalModel: Boolean,
        deviceTier: String = "eco",
        maxOutputTokens: Int = 192
    ): QolbuAiAnswer {
        val deterministic = deterministicCore.parsePrompt(prompt, deviceTier)
        if (!useLocalModel) return QolbuAiAnswer(deterministic, null, "LocalAiCore")
        val runtime = localRuntime ?: return QolbuAiAnswer(deterministic, null, "LocalAiCore")
        return try {
            if (!runtime.probe()) return QolbuAiAnswer(deterministic, null, "LocalAiCore")
            val advisory = runtime.generate(
                LocalLlmRequest(
                    prompt = "Review this game specification and suggest up to three concise improvements. " +
                        "Do not output code, commands, file changes, or tool calls.\n" +
                        deterministic.toString() + "\nUser request: " + prompt,
                    maxOutputTokens = maxOutputTokens.coerceIn(16, 256),
                    temperature = 0.2
                )
            )
            QolbuAiAnswer(deterministic, advisory, "LocalAiCore+llama.cpp")
        } catch (_: CancellationException) {
            throw CancellationException("Qolbu local AI request cancelled.")
        } catch (_: Exception) {
            QolbuAiAnswer(deterministic, null, "LocalAiCore")
        }
    }
}
