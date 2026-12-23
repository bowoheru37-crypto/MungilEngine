package ai.mungil.engine

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.nio.charset.StandardCharsets
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/**
 * Optional OpenAI-compatible LM Studio client.
 *
 * This adapter is deliberately separate from LocalAiCore: rules-only planning
 * remains available when LM Studio is absent, offline, or not configured.
 * No API token is persisted by this class.
 */
data class LmStudioConfig(
    val baseUrl: String,
    val model: String,
    val apiToken: String? = null,
    val allowInsecurePrivateNetwork: Boolean = false,
    val connectTimeoutMs: Int = 4_000,
    val readTimeoutMs: Int = 30_000,
    val maxResponseBytes: Int = 1_048_576
) {
    init {
        require(model.isNotBlank() && model.length <= 256) { "LM Studio model id is invalid." }
        require(connectTimeoutMs in 500..120_000) { "Connect timeout is outside the allowed range." }
        require(readTimeoutMs in 500..120_000) { "Read timeout is outside the allowed range." }
        require(maxResponseBytes in 1_024..4_194_304) { "Response limit is outside the allowed range." }
        require(apiToken == null || (apiToken.length <= 4_096 && apiToken.none { it.code == 10 || it.code == 13 })) {
            "LM Studio API token is invalid."
        }
        validateBaseUrl(baseUrl, allowInsecurePrivateNetwork)
    }

    companion object {
        fun validateBaseUrl(value: String, allowInsecurePrivateNetwork: Boolean = false): URI {
            val uri = try {
                URI(value.trim())
            } catch (_: Exception) {
                throw IllegalArgumentException("LM Studio URL is invalid.")
            }
            val scheme = uri.scheme?.lowercase()
            val host = uri.host?.removePrefix("[")?.removeSuffix("]")?.lowercase()
            require((scheme == "https" || scheme == "http") && !host.isNullOrBlank()) {
                "LM Studio URL must use HTTP or HTTPS and include a host."
            }
            require(uri.userInfo == null && uri.query == null && uri.fragment == null) {
                "Credentials, query strings, and fragments are not allowed in the base URL."
            }
            require(uri.path.isNullOrEmpty() || uri.path == "/") {
                "Use the server origin only, without an API path."
            }
            require(uri.port == -1 || uri.port in 1..65_535) { "LM Studio port is invalid." }
            if (scheme == "http") {
                require(allowInsecurePrivateNetwork && isPrivateHost(host!!)) {
                    "Plain HTTP is allowed only when explicitly enabled for a private or loopback host."
                }
            }
            require(!isBlockedSpecialHost(host!!)) {
                "LM Studio host address is not permitted."
            }
            return uri
        }

        private fun isBlockedSpecialHost(host: String): Boolean {
            if (host == "0.0.0.0" || host == "::" || host == "::0") return true
            if (host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("ff")) return true
            val octets = host.split(".").map { it.toIntOrNull() }
            if (octets.size != 4 || octets.any { it == null || it !in 0..255 }) return false
            val a = octets[0]!!
            val b = octets[1]!!
            return a == 0 || (a == 169 && b == 254) || a >= 224
        }

        private fun isPrivateHost(host: String): Boolean {
            if (host == "localhost" || host == "::1") return true
            val octets = host.split(".").map { it.toIntOrNull() }
            if (octets.size != 4 || octets.any { it == null || it !in 0..255 }) return false
            val a = octets[0]!!
            val b = octets[1]!!
            return a == 10 ||
                (a == 172 && b in 16..31) ||
                (a == 192 && b == 168) ||
                a == 127
        }
    }
}

data class LmStudioMessage(val role: String, val content: String) {
    init {
        require(role in setOf("system", "user", "assistant", "tool")) { "Unsupported chat role." }
        require(content.length <= 32_768) { "Message is too large." }
    }
}

interface StructuredAiProvider {
    suspend fun completeStructured(
        messages: List<LmStudioMessage>,
        schemaName: String,
        schema: JsonObject,
        maxTokens: Int = 768
    ): JsonElement
}

data class LmStudioProbeResult(
    val reachable: Boolean,
    val models: List<String>,
    val descriptor: ProviderDescriptor,
    val error: String? = null
)

/** Installed model metadata exposed by LM Studio's native v1 API. */
data class LmStudioModel(
    val key: String, val displayName: String, val type: String, val sizeBytes: Long?,
    val maxContextLength: Int?, val supportsVision: Boolean, val supportsToolUse: Boolean,
    val loadedInstanceIds: List<String>
)
data class LmStudioModelLoadResult(val instanceId: String, val status: String, val loadTimeSeconds: Double?)
data class LmStudioDownloadStatus(
    val jobId: String?, val status: String, val totalSizeBytes: Long?, val downloadedBytes: Long?,
    val bytesPerSecond: Double?, val estimatedCompletion: String?
)

class LmStudioProvider(private val config: LmStudioConfig) : StructuredAiProvider {
    private val json = Json { ignoreUnknownKeys = true }

    /** A provider descriptor is READY only after a successful probe. */
    fun descriptor(probedReady: Boolean = false): ProviderDescriptor = ProviderDescriptor(
        id = "lm-studio",
        capabilities = setOf("chat", "structured-json", "model-list", "model-catalog", "model-load", "model-unload", "model-download", "embeddings"),
        state = if (probedReady) ProviderState.READY else ProviderState.AVAILABLE,
        isLocal = true,
        isMetered = false,
        maxInputBytes = MAX_REQUEST_BYTES
    )

    /** Safe offline-tolerant server probe returning discovered models and readiness state. */
    suspend fun probe(): LmStudioProbeResult {
        return try {
            val models = listModels()
            LmStudioProbeResult(
                reachable = true,
                models = models,
                descriptor = descriptor(probedReady = true)
            )
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            LmStudioProbeResult(
                reachable = false,
                models = emptyList(),
                descriptor = descriptor(probedReady = false),
                error = error.message?.take(160) ?: "LM Studio server is unreachable."
            )
        }
    }


    /** Lists installed models and their loaded instances using LM Studio's native v1 model-management API. */
    suspend fun listAvailableModels(): List<LmStudioModel> = withContext(Dispatchers.IO) {
        currentCoroutineContext().ensureActive()
        val response = request("/api/v1/models", "GET", null)
        val models = response.jsonObject["models"]?.jsonArray
            ?: throw IOException("LM Studio model catalog response missing models array.")
        models.take(MAX_MODELS).mapNotNull { element ->
            val item = element as? JsonObject ?: return@mapNotNull null
            val key = item["key"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
            if (!isSafeIdentifier(key)) return@mapNotNull null
            val caps = item["capabilities"] as? JsonObject
            val instances = item["loaded_instances"] as? JsonArray ?: JsonArray(emptyList())
            LmStudioModel(
                key, item["display_name"]?.jsonPrimitive?.contentOrNull?.take(256) ?: key,
                item["type"]?.jsonPrimitive?.contentOrNull?.take(24) ?: "unknown",
                item["size_bytes"]?.jsonPrimitive?.contentOrNull?.toLongOrNull()?.takeIf { it >= 0 },
                item["max_context_length"]?.jsonPrimitive?.contentOrNull?.toIntOrNull()?.takeIf { it > 0 },
                caps?.get("vision")?.jsonPrimitive?.contentOrNull?.toBooleanStrictOrNull() ?: false,
                caps?.get("trained_for_tool_use")?.jsonPrimitive?.contentOrNull?.toBooleanStrictOrNull() ?: false,
                instances.mapNotNull { (it as? JsonObject)?.get("id")?.jsonPrimitive?.contentOrNull?.takeIf(::isSafeIdentifier) }
                    .take(MAX_LOADED_INSTANCES)
            )
        }
    }

    /** Loads a model into memory with bounded resource settings. */
    suspend fun loadModel(
        modelId: String, contextLength: Int? = null, evalBatchSize: Int? = null,
        flashAttention: Boolean? = null, offloadKvCacheToGpu: Boolean? = null
    ): LmStudioModelLoadResult {
        require(isSafeIdentifier(modelId)) { "LM Studio model id is invalid." }
        require(contextLength == null || contextLength in 256..1_048_576) { "Context length is outside the allowed range." }
        require(evalBatchSize == null || evalBatchSize in 1..16_384) { "Evaluation batch size is outside the allowed range." }
        val body = buildJsonObject {
            put("model", modelId)
            contextLength?.let { put("context_length", it) }
            evalBatchSize?.let { put("eval_batch_size", it) }
            flashAttention?.let { put("flash_attention", it) }
            offloadKvCacheToGpu?.let { put("offload_kv_cache_to_gpu", it) }
        }
        val encoded = json.encodeToString(JsonObject.serializer(), body)
        val response = withContext(Dispatchers.IO) {
            currentCoroutineContext().ensureActive()
            request("/api/v1/models/load", "POST", encoded)
        }.jsonObject
        val instanceId = response["instance_id"]?.jsonPrimitive?.contentOrNull
            ?: throw IOException("LM Studio load response missing instance_id.")
        if (!isSafeIdentifier(instanceId)) throw IOException("LM Studio returned an invalid model instance id.")
        val status = response["status"]?.jsonPrimitive?.contentOrNull ?: "unknown"
        if (status != "loaded") throw IOException("LM Studio model load did not complete successfully.")
        return LmStudioModelLoadResult(
            instanceId, status,
            response["load_time_seconds"]?.jsonPrimitive?.contentOrNull?.toDoubleOrNull()
                ?.takeIf { it.isFinite() && it >= 0.0 }
        )
    }

    /** Unloads exactly one model instance. */
    suspend fun unloadModel(instanceId: String): String {
        require(isSafeIdentifier(instanceId)) { "LM Studio model instance id is invalid." }
        val body = buildJsonObject { put("instance_id", instanceId) }
        val encoded = json.encodeToString(JsonObject.serializer(), body)
        val response = withContext(Dispatchers.IO) {
            currentCoroutineContext().ensureActive()
            request("/api/v1/models/unload", "POST", encoded)
        }.jsonObject
        val unloadedId = response["instance_id"]?.jsonPrimitive?.contentOrNull
            ?: throw IOException("LM Studio unload response missing instance_id.")
        if (unloadedId != instanceId) throw IOException("LM Studio unloaded a different model instance.")
        return unloadedId
    }

    /** Starts a model download from a catalog id or exact Hugging Face HTTPS URL. */
    suspend fun downloadModel(model: String, quantization: String? = null): LmStudioDownloadStatus {
        require(if (model.contains("://")) isAllowedHuggingFaceModelUrl(model) else isSafeIdentifier(model)) {
            "Model must be a valid catalog identifier or HTTPS Hugging Face model URL."
        }
        require(quantization == null || quantization.matches(Regex("[A-Za-z0-9_-]{1,32}"))) {
            "Model quantization is invalid."
        }
        val body = buildJsonObject {
            put("model", model)
            quantization?.let { put("quantization", it) }
        }
        val encoded = json.encodeToString(JsonObject.serializer(), body)
        val response = withContext(Dispatchers.IO) {
            currentCoroutineContext().ensureActive()
            request("/api/v1/models/download", "POST", encoded)
        }
        return parseDownloadStatus(response)
    }

    /** Reads one download job; polling and backoff remain with the caller. */
    suspend fun getDownloadStatus(jobId: String): LmStudioDownloadStatus {
        require(jobId.matches(Regex("[A-Za-z0-9_-]{1,128}"))) { "LM Studio download job id is invalid." }
        val response = withContext(Dispatchers.IO) {
            currentCoroutineContext().ensureActive()
            request("/api/v1/models/download/status/$jobId", "GET", null)
        }
        return parseDownloadStatus(response)
    }

    private fun parseDownloadStatus(element: JsonElement): LmStudioDownloadStatus {
        val obj = element as? JsonObject ?: throw IOException("LM Studio download response is invalid.")
        val status = obj["status"]?.jsonPrimitive?.contentOrNull
            ?: throw IOException("LM Studio download response missing status.")
        if (status !in setOf("downloading", "paused", "completed", "failed", "already_downloaded")) {
            throw IOException("LM Studio returned an unknown download status.")
        }
        val rawJobId = obj["job_id"]?.jsonPrimitive?.contentOrNull
        val jobId = rawJobId?.also {
            if (!it.matches(Regex("[A-Za-z0-9_-]{1,128}"))) throw IOException("LM Studio returned an invalid download job id.")
        }
        if (status != "already_downloaded" && jobId == null) {
            throw IOException("LM Studio download response is missing its job id.")
        }
        fun number(name: String): Long? = obj[name]?.jsonPrimitive?.contentOrNull?.toLongOrNull()?.takeIf { it >= 0L }
        val totalBytes = number("total_size_bytes")
        val downloadedBytes = number("downloaded_bytes")
        if (totalBytes != null && downloadedBytes != null && downloadedBytes > totalBytes) {
            throw IOException("LM Studio download progress exceeds the reported total size.")
        }
        return LmStudioDownloadStatus(
            jobId, status, totalBytes, downloadedBytes,
            obj["bytes_per_second"]?.jsonPrimitive?.contentOrNull?.toDoubleOrNull()?.takeIf { it.isFinite() && it >= 0.0 },
            obj["estimated_completion"]?.jsonPrimitive?.contentOrNull?.take(64)
        )
    }

    private fun isSafeIdentifier(value: String): Boolean =
        value.isNotBlank() && value.length <= 256 &&
            value.none { it.isISOControl() || it == '?' || it == '#' || it == '\\' } &&
            value.split('/').all { segment -> segment.isNotBlank() && segment != "." && segment != ".." }

    private fun isAllowedHuggingFaceModelUrl(value: String): Boolean = try {
        val uri = URI(value)
        uri.scheme == "https" && uri.host.equals("huggingface.co", ignoreCase = true) &&
            uri.userInfo == null && uri.query == null && uri.fragment == null &&
            uri.path.length in 2..512 && uri.path.startsWith("/") &&
            uri.path.split("/").drop(1).all { it.isNotBlank() && it != "." && it != ".." }
    } catch (_: Exception) { false }

    /** Lists models exposed by GET /v1/models. */
    suspend fun listModels(): List<String> = withContext(Dispatchers.IO) {
        currentCoroutineContext().ensureActive()
        val response = request("/v1/models", "GET", null)
        val data = response.jsonObject["data"]?.jsonArray ?: JsonArray(emptyList())
        data.mapNotNull { item ->
            item.jsonObject["id"]?.jsonPrimitive?.contentOrNull
        }.filter { it.isNotBlank() }.take(MAX_MODELS)
    }

    /** Generates bounded dense embeddings via POST /v1/embeddings. */
    suspend fun embed(inputs: List<String>, embedModel: String? = null): List<List<Double>> {
        require(inputs.isNotEmpty() && inputs.size <= MAX_EMBED_INPUTS) {
            "Embedding input count is outside the allowed range."
        }
        val cleanInputs = inputs.map { item ->
            require(item.isNotBlank() && item.length <= MAX_EMBED_CHARS) {
                "Each embedding input must be 1..$MAX_EMBED_CHARS characters."
            }
            item
        }
        val targetModel = (embedModel?.trim()?.takeIf { it.isNotEmpty() } ?: config.model).also {
            require(it.length <= 256) { "Embedding model id is invalid." }
        }
        val body = buildJsonObject {
            put("model", targetModel)
            put("input", buildJsonArray {
                cleanInputs.forEach { add(JsonPrimitive(it)) }
            })
        }
        val encoded = json.encodeToString(JsonObject.serializer(), body)
        require(encoded.toByteArray(StandardCharsets.UTF_8).size <= MAX_REQUEST_BYTES) {
            "LM Studio embedding request exceeds the configured size limit."
        }
        val response = withContext(Dispatchers.IO) {
            currentCoroutineContext().ensureActive()
            request("/v1/embeddings", "POST", encoded)
        }
        val data = response.jsonObject["data"]?.jsonArray
            ?: throw IOException("LM Studio embeddings response missing data array.")
        return data.take(MAX_EMBED_INPUTS).map { entry ->
            val vec = entry.jsonObject["embedding"]?.jsonArray
                ?: throw IOException("LM Studio embedding entry missing vector.")
            vec.mapNotNull { el -> el.jsonPrimitive.contentOrNull?.toDoubleOrNull()?.takeIf { it.isFinite() } }
        }
    }

    /** Non-streaming chat completion. Use bounded calls from a worker, not a frame loop. */
    suspend fun complete(
        messages: List<LmStudioMessage>,
        maxTokens: Int = 512,
        temperature: Double = 0.2
    ): String {
        require(messages.isNotEmpty() && messages.size <= MAX_MESSAGES) { "Message count is outside the allowed range." }
        require(maxTokens in 1..MAX_OUTPUT_TOKENS) { "Output token limit is outside the allowed range." }
        require(temperature.isFinite() && temperature in 0.0..2.0) { "Temperature is invalid." }
        val body = buildJsonObject {
            put("model", config.model)
            put("messages", buildJsonArray {
                messages.forEach { message ->
                    add(buildJsonObject {
                        put("role", message.role)
                        put("content", message.content)
                    })
                }
            })
            put("max_tokens", maxTokens)
            put("temperature", temperature)
            put("stream", false)
        }
        val encoded = json.encodeToString(JsonObject.serializer(), body)
        require(encoded.toByteArray(StandardCharsets.UTF_8).size <= MAX_REQUEST_BYTES) {
            "LM Studio request exceeds the configured size limit."
        }
        val response = withContext(Dispatchers.IO) { request("/v1/chat/completions", "POST", encoded) }
        val content = response.jsonObject["choices"]?.jsonArray
            ?.firstOrNull()?.jsonObject?.get("message")?.jsonObject
            ?.get("content")?.jsonPrimitive?.contentOrNull
        return content?.take(MAX_RESPONSE_CHARS)
            ?: throw IOException("LM Studio response did not contain assistant text.")
    }

    /** Requests JSON-schema output. The model must support structured output. */
    override suspend fun completeStructured(
        messages: List<LmStudioMessage>,
        schemaName: String,
        schema: JsonObject,
        maxTokens: Int
    ): JsonElement {
        require(schemaName.matches(Regex("[A-Za-z0-9_-]{1,64}"))) { "Schema name is invalid." }
        require(messages.isNotEmpty() && messages.size <= MAX_MESSAGES) { "Message count is outside the allowed range." }
        require(maxTokens in 1..MAX_OUTPUT_TOKENS) { "Output token limit is outside the allowed range." }
        val body = buildJsonObject {
            put("model", config.model)
            put("messages", buildJsonArray {
                messages.forEach { message ->
                    add(buildJsonObject {
                        put("role", message.role)
                        put("content", message.content)
                    })
                }
            })
            put("max_tokens", maxTokens)
            put("stream", false)
            put("response_format", buildJsonObject {
                put("type", "json_schema")
                put("json_schema", buildJsonObject {
                    put("name", schemaName)
                    put("strict", JsonPrimitive(true))
                    put("schema", schema)
                })
            })
        }
        val encoded = json.encodeToString(JsonObject.serializer(), body)
        require(encoded.toByteArray(StandardCharsets.UTF_8).size <= MAX_REQUEST_BYTES) {
            "LM Studio request exceeds the configured size limit."
        }
        val response = withContext(Dispatchers.IO) { request("/v1/chat/completions", "POST", encoded) }
        val content = response.jsonObject["choices"]?.jsonArray
            ?.firstOrNull()?.jsonObject?.get("message")?.jsonObject
            ?.get("content")?.jsonPrimitive?.contentOrNull
            ?: throw IOException("LM Studio response did not contain structured assistant text.")
        return try {
            json.parseToJsonElement(content)
        } catch (_: Exception) {
            throw IOException("LM Studio returned invalid JSON.")
        }
    }

    private fun request(path: String, method: String, body: String?): JsonElement {
        val uri = LmStudioConfig.validateBaseUrl(config.baseUrl, config.allowInsecurePrivateNetwork)
        val connection = (URI(uri.toString().trimEnd('/') + path).toURL().openConnection() as HttpURLConnection)
        try {
            connection.requestMethod = method
            connection.connectTimeout = config.connectTimeoutMs
            connection.readTimeout = config.readTimeoutMs
            connection.useCaches = false
            connection.setRequestProperty("Accept", "application/json")
            config.apiToken?.takeIf { it.isNotBlank() }?.let {
                connection.setRequestProperty("Authorization", "Bearer $it")
            }
            if (body != null) {
                val bytes = body.toByteArray(StandardCharsets.UTF_8)
                require(bytes.size <= MAX_REQUEST_BYTES) { "LM Studio request exceeds the configured size limit." }
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                connection.setFixedLengthStreamingMode(bytes.size)
                connection.outputStream.use { it.write(bytes) }
            }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val responseText = stream?.use { readBounded(it, config.maxResponseBytes) }.orEmpty()
            if (status !in 200..299) {
                throw IOException("LM Studio HTTP $status: ${responseText.take(256)}")
            }
            return try {
                json.parseToJsonElement(responseText)
            } catch (_: Exception) {
                throw IOException("LM Studio returned an invalid JSON response.")
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun readBounded(input: java.io.InputStream, limit: Int): String {
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(8_192)
        var total = 0
        while (true) {
            if (Thread.currentThread().isInterrupted) {
                throw IOException("LM Studio request cancelled.")
            }
            val count = input.read(buffer)
            if (count < 0) break
            total += count
            if (total > limit) throw IOException("LM Studio response exceeded the configured size limit.")
            output.write(buffer, 0, count)
        }
        return output.toString("UTF-8")
    }

    companion object {
        const val MAX_REQUEST_BYTES = 65_536
        const val MAX_RESPONSE_CHARS = 32_768
        const val MAX_OUTPUT_TOKENS = 2_048
        const val MAX_MESSAGES = 64
        const val MAX_MODELS = 64
        const val MAX_LOADED_INSTANCES = 16
        const val MAX_EMBED_INPUTS = 16
        const val MAX_EMBED_CHARS = 8_192
    }
}
