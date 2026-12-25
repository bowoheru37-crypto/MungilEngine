package ai.mungil.engine

import java.net.URI
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Bounded, loopback-only adapter for llama.cpp's OpenAI-compatible server.
 * Model weights and the inference process remain outside the APK.
 */
data class LocalLlmConfig(
    val baseUrl: String = "http://127.0.0.1:8080",
    val modelId: String,
    val contextTokens: Int = 1_024,
    val maxOutputTokens: Int = 192,
    val connectTimeoutMs: Int = 2_000,
    val readTimeoutMs: Int = 45_000
) {
    init {
        require(modelId.isNotBlank() && modelId.length <= 256) { "Model id is invalid." }
        require(contextTokens in 256..4_096) { "Context must stay within the mobile-safe 256..4096 token range." }
        require(maxOutputTokens in 16..512 && maxOutputTokens < contextTokens) {
            "Output token limit must be 16..512 and smaller than the context."
        }
        require(connectTimeoutMs in 500..15_000 && readTimeoutMs in 1_000..120_000) {
            "Runtime timeout is outside the allowed range."
        }
        val uri = URI(baseUrl.trim())
        val host = uri.host?.lowercase()
        require(uri.scheme == "http" && host != null && host in LOOPBACK_HOSTS) {
            "On-device inference must use the HTTP loopback address only."
        }
        require(uri.userInfo == null && uri.query == null && uri.fragment == null &&
            (uri.path.isNullOrEmpty() || uri.path == "/")) {
            "Use a loopback server origin without credentials, path, query, or fragment."
        }
    }

    companion object {
        private val LOOPBACK_HOSTS = setOf("127.0.0.1", "localhost", "::1")
    }
}

data class LocalLlmRequest(
    val prompt: String,
    val systemInstruction: String = "You are MUNGIL's concise, safe, offline game-development assistant.",
    val maxOutputTokens: Int = 192,
    val temperature: Double = 0.2
) {
    init {
        require(prompt.isNotBlank() && prompt.length <= MAX_PROMPT_CHARS) { "Prompt is empty or too large." }
        require(systemInstruction.length <= 2_048) { "System instruction is too large." }
        require(maxOutputTokens in 16..512) { "Output token limit is outside the allowed range." }
        require(temperature.isFinite() && temperature in 0.0..1.0) { "Temperature is outside the allowed range." }
    }

    companion object { const val MAX_PROMPT_CHARS = 8_192 }
}

enum class LocalLlmState { DISABLED, PROBING, NEEDS_BENCHMARK, READY, DEGRADED }

data class LocalLlmBenchmark(
    val modelId: String,
    val elapsedMs: Long,
    val estimatedOutputTokens: Int,
    val estimatedTokensPerSecond: Double,
    val passed: Boolean,
    val note: String
)

data class LocalLlmResult(
    val text: String?,
    val state: LocalLlmState,
    val reason: String? = null
)

interface LocalLlmBackend {
    val id: String
    suspend fun probe(): Boolean
    suspend fun generate(request: LocalLlmRequest): String

    /** Cancel the active native/provider request without silently switching providers. */
    fun cancel() {}

    /** Release model/context resources when the selected backend is unloaded. */
    suspend fun close() {}
}

/**
 * Explicit warm-up benchmark gates model use. No automatic cloud fallback.
 * Call from a ViewModel/worker, never from Compose rendering or game frames.
 */
class LocalLlmCoordinator(
    private val backend: LocalLlmBackend,
    private val modelId: String
) {
    private val stateRef = AtomicReference(LocalLlmState.DISABLED)

    val state: LocalLlmState get() = stateRef.get()

    suspend fun warmUpAndBenchmark(): LocalLlmBenchmark {
        stateRef.set(LocalLlmState.PROBING)
        try {
            val loadStartedAt = System.nanoTime()
            val available = withTimeoutOrNull(MAX_MODEL_LOAD_MS) { backend.probe() } ?: false
            val loadElapsedMs = ((System.nanoTime() - loadStartedAt) / 1_000_000L).coerceAtLeast(0L)
            if (!available) {
                stateRef.set(LocalLlmState.DISABLED)
                val note = if (loadElapsedMs >= MAX_MODEL_LOAD_MS - 1_000L) {
                    "Local model loading exceeded the 120-second deadline."
                } else {
                    "Local runtime/model is unavailable or exceeds the available-memory budget."
                }
                return LocalLlmBenchmark(modelId, loadElapsedMs, 0, 0.0, false, note)
            }
            stateRef.set(LocalLlmState.NEEDS_BENCHMARK)
            val start = System.nanoTime()
            val output = withTimeoutOrNull(MAX_WARMUP_MS) {
                backend.generate(
                    LocalLlmRequest(
                        prompt = "Reply with one short sentence confirming that local inference is working.",
                        maxOutputTokens = 48,
                        temperature = 0.0
                    )
                ).trim()
            }
            if (output == null) {
                stateRef.set(LocalLlmState.DEGRADED)
                return LocalLlmBenchmark(modelId, MAX_WARMUP_MS, 0, 0.0, false, "Local warm-up exceeded the 45-second deadline.")
            }
            val elapsedMs = ((System.nanoTime() - start) / 1_000_000L).coerceAtLeast(1L)
            if (output.isBlank()) {
                stateRef.set(LocalLlmState.DEGRADED)
                return LocalLlmBenchmark(modelId, elapsedMs, 0, 0.0, false, "Warm-up returned empty output.")
            }
            // Approximation only; provider token usage is not exposed by this adapter.
            val estimatedTokens = output.split(Regex("\\s+")).size
            val rate = estimatedTokens * 1_000.0 / elapsedMs
            val passed = elapsedMs <= MAX_WARMUP_MS
            stateRef.set(if (passed) LocalLlmState.READY else LocalLlmState.DEGRADED)
            return LocalLlmBenchmark(
                modelId, elapsedMs, estimatedTokens, rate, passed,
                if (passed) "Warm-up passed; token count and throughput are estimates."
                else "Warm-up exceeded the mobile latency gate; use rules-only mode or a smaller model."
            )
        } catch (cancelled: CancellationException) {
            stateRef.set(LocalLlmState.DISABLED)
            throw cancelled
        } catch (error: Exception) {
            stateRef.set(LocalLlmState.DEGRADED)
            return LocalLlmBenchmark(modelId, 0, 0, 0.0, false, error.message?.take(160) ?: "Local runtime failed.")
        }
    }

    suspend fun generate(request: LocalLlmRequest): LocalLlmResult {
        if (stateRef.get() != LocalLlmState.READY) {
            return LocalLlmResult(null, stateRef.get(), "Run a successful local warm-up benchmark first.")
        }
        return try {
            val bounded = request.copy(maxOutputTokens = request.maxOutputTokens.coerceAtMost(512))
            val text = backend.generate(bounded).take(MAX_OUTPUT_CHARS).trim()
            if (text.isBlank()) LocalLlmResult(null, LocalLlmState.DEGRADED, "Model returned empty output.")
            else LocalLlmResult(text, LocalLlmState.READY)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            stateRef.set(LocalLlmState.DEGRADED)
            LocalLlmResult(null, LocalLlmState.DEGRADED, error.message?.take(160) ?: "Local generation failed.")
        }
    }

    fun cancel() {
        backend.cancel()
    }

    suspend fun close() {
        backend.cancel()
        try {
            backend.close()
        } finally {
            stateRef.set(LocalLlmState.DISABLED)
        }
    }

    companion object {
        const val MAX_MODEL_LOAD_MS = 120_000L
        const val MAX_WARMUP_MS = 45_000L
        const val MAX_OUTPUT_CHARS = 16_384
    }
}


/**
 * Run the initial model warm-up and guarantee backend cleanup when it fails.
 * Cancellation cleanup is non-cancellable so native handles are not leaked.
 */
internal suspend fun LocalLlmCoordinator.warmUpAndCloseOnFailure(): LocalLlmBenchmark {
    try {
        val benchmark = warmUpAndBenchmark()
        if (!benchmark.passed) {
            withContext(NonCancellable) { close() }
        }
        return benchmark
    } catch (failure: Throwable) {
        withContext(NonCancellable) { close() }
        throw failure
    }
}


/**
 * OpenAI-compatible Ollama endpoint configuration. Loopback HTTP is allowed
 * for on-device development; private-LAN HTTP requires explicit opt-in.
 */
data class OllamaLocalLlmConfig(
    val baseUrl: String = "http://127.0.0.1:11434",
    val modelId: String,
    val apiToken: String? = null,
    val allowInsecurePrivateNetwork: Boolean = false,
    val maxOutputTokens: Int = 384,
    val connectTimeoutMs: Int = 4_000,
    val readTimeoutMs: Int = 45_000
) {
    init {
        require(modelId.isNotBlank() && modelId.length <= 256 && modelId.none { it.isISOControl() }) {
            "Ollama model id is invalid."
        }
        require(maxOutputTokens in 16..512) { "Ollama output token limit is outside the mobile-safe range." }
        require(connectTimeoutMs in 500..30_000 && readTimeoutMs in 1_000..120_000) {
            "Ollama timeout is outside the allowed range."
        }
        require(apiToken == null || (apiToken.length <= 4_096 && apiToken.none { it.code == 10 || it.code == 13 })) {
            "Ollama API token is invalid."
        }
        LmStudioConfig.validateBaseUrl(baseUrl, allowInsecurePrivateNetwork || isLoopback(baseUrl))
    }

    fun permitsPrivateHttp(): Boolean = allowInsecurePrivateNetwork || isLoopback(baseUrl)

    companion object {
        private fun isLoopback(value: String): Boolean = try {
            val host = URI(value.trim()).host?.lowercase()?.removePrefix("[")?.removeSuffix("]")
            host != null && host in setOf("127.0.0.1", "localhost", "::1")
        } catch (_: Exception) { false }
    }
}

/** Ollama's OpenAI-compatible API reuses the existing bounded HTTP adapter. */
class OllamaLocalAiBackend(config: OllamaLocalLlmConfig) : LocalLlmBackend {
    override val id: String = "ollama-openai-compatible"
    private val modelId = config.modelId
    private val maxOutputTokens = config.maxOutputTokens
    private val provider = LmStudioProvider(
        LmStudioConfig(
            baseUrl = config.baseUrl,
            model = config.modelId,
            apiToken = config.apiToken,
            allowInsecurePrivateNetwork = config.permitsPrivateHttp(),
            connectTimeoutMs = config.connectTimeoutMs,
            readTimeoutMs = config.readTimeoutMs,
            maxResponseBytes = 65_536
        )
    )

    override suspend fun probe(): Boolean = modelId in provider.listModels()

    override suspend fun generate(request: LocalLlmRequest): String =
        provider.complete(
            messages = listOf(
                LmStudioMessage("system", request.systemInstruction),
                LmStudioMessage("user", request.prompt)
            ),
            maxTokens = minOf(request.maxOutputTokens, maxOutputTokens),
            temperature = request.temperature
        )
}

/** Concrete backend for a llama.cpp server bound to 127.0.0.1 on the same device. */
class LlamaCppLoopbackBackend(config: LocalLlmConfig) : LocalLlmBackend {
    override val id: String = "llama.cpp-loopback"
    private val modelId = config.modelId
    private val provider = LmStudioProvider(
        LmStudioConfig(
            baseUrl = config.baseUrl,
            model = config.modelId,
            allowInsecurePrivateNetwork = true,
            connectTimeoutMs = config.connectTimeoutMs,
            readTimeoutMs = config.readTimeoutMs,
            maxResponseBytes = 65_536
        )
    )

    override suspend fun probe(): Boolean = modelId in provider.listModels()

    override suspend fun generate(request: LocalLlmRequest): String =
        provider.complete(
            messages = listOf(
                LmStudioMessage("system", request.systemInstruction),
                LmStudioMessage("user", request.prompt)
            ),
            maxTokens = request.maxOutputTokens,
            temperature = request.temperature
        )
}
