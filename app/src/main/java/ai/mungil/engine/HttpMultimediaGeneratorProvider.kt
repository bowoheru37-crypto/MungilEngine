package ai.mungil.engine

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URI

/**
 * Async REST adapter for a user-owned MUNGIL gateway.
 *
 * Remote gateways require HTTPS. Cleartext is restricted to explicit local
 * development hosts. Redirects are disabled so bearer credentials cannot be
 * forwarded to an untrusted redirect target.
 */
class HttpMultimediaGeneratorProvider(
    private val baseUrl: String,
    private val bearerToken: String,
    override val descriptor: GeneratorProvider
) : MultimediaGeneratorProvider {
    private val json = Json { ignoreUnknownKeys = true; explicitNulls = false }

    override suspend fun submit(request: MediaGenerationRequest): GenerationState = withContext(Dispatchers.IO) {
        if (request.kind == MediaKind.IMAGE) require(request.mode == GenerationMode.TEXT_TO_MEDIA) {
            "Image-to-image/reference editing is not enabled by the current image endpoint."
        }
        val payload = buildRequestPayload(request)
        val encoded = payload.toString()
        require(encoded.toByteArray(Charsets.UTF_8).size <= MAX_REQUEST_BYTES) {
            "Generation request exceeds the configured size limit."
        }
        if (request.kind == MediaKind.IMAGE) {
            parseImageState(execute("POST", "/api/images/generate", encoded))
        } else {
            parseState(execute("POST", "/v1/generations", encoded), null)
        }
    }

    internal fun buildRequestPayload(request: MediaGenerationRequest): JsonObject {
        require(request.prompt.isNotBlank()) { "Prompt cannot be empty." }
        require(request.prompt.length <= MAX_PROMPT_CHARS) { "Prompt is too large." }
        require(request.negativePrompt.length <= MAX_PROMPT_CHARS) { "Negative prompt is too large." }
        require(request.referenceUris.size <= MAX_REFERENCE_URIS) { "Too many reference URIs." }

        val ctx = request.generationContext
        val resolved = ctx?.let {
            GenerationContextResolver.resolve(
                prompt = request.prompt,
                seed = request.seed?.toInt() ?: request.prompt.hashCode(),
                explicitContext = it
            )
        }
        val finalPrompt = if (resolved != null && request.kind != MediaKind.IMAGE) {
            GenerationContextResolver.buildDescriptivePrompt(
                basePrompt = request.prompt,
                context = resolved.context,
                mediaKind = request.kind,
                aspectRatio = request.aspectRatio,
                isHuman = resolved.isHumanCharacter,
                objectKind = resolved.objectKind,
                archetype = resolved.archetype,
                primaryHex = resolved.primaryHex,
                hairHex = resolved.hairHex,
                accentHex = resolved.accentHex
            ).take(MAX_PROMPT_CHARS)
        } else {
            request.prompt
        }

        return buildJsonObject {
            put("kind", request.kind.name.lowercase())
            put("mode", request.mode.name.lowercase())
            put("prompt", finalPrompt)
            val resolvedContext = resolved?.context ?: ctx
            if (resolvedContext != null) {
                putJsonObject("generationContext") {
                    put("CameraPerspective", resolvedContext.cameraPerspective.id)
                    put("ArtStyle", resolvedContext.artStyle.id)
                    put("SkillMovement", resolvedContext.skillMovement.id)
                    put("BehavioralStyle", resolvedContext.behavioralStyle.id)
                    put("DressStyle", resolvedContext.dressStyle.id)
                    put("HairStyle", resolvedContext.hairStyle.id)
                    put("BodySilhouette", resolvedContext.bodySilhouette.id)
                    put("DimensionMode", resolvedContext.dimensionMode.id)
                    put("MoodExpression", resolvedContext.moodExpression)
                    put("LightingCue", resolvedContext.lightingCue)
                    put("PropOrWeapon", resolvedContext.propOrWeapon)
                    put("ColorMood", resolvedContext.colorMood)
                }
            }
            if (request.kind == MediaKind.IMAGE) {
                val dimensions = dimensionsForAspect(request.aspectRatio)
                put("provider", request.providerId?.takeIf { it != "user-gateway" } ?: "auto")
                put("negativePrompt", request.negativePrompt)
                put("aspectRatio", request.aspectRatio)
                put("width", request.width?.coerceIn(256, 2048) ?: dimensions.first)
                put("height", request.height?.coerceIn(256, 2048) ?: dimensions.second)
                request.variationSalt?.let { put("variationSalt", it and 0xffff_ffffL) }
                request.steps?.let { put("steps", it.coerceIn(1, 100)) }
                request.cfgScale?.let { put("cfgScale", it.coerceIn(0f, 30f)) }
                request.guidanceScale?.let { put("guidanceScale", it.coerceIn(0f, 30f)) }
                request.sampler?.let { put("sampler", it.take(80)) }
                request.scheduler?.let { put("scheduler", it.take(80)) }
                request.denoise?.let { put("denoise", it.coerceIn(0f, 1f)) }
                request.stylePreset?.let { put("stylePreset", it.take(80)) }
            } else {
                put("negative_prompt", request.negativePrompt)
                put("aspect_ratio", request.aspectRatio)
                request.durationSeconds?.let { put("duration_seconds", it) }
            }
            request.seed?.let { put("seed", it and 0xffff_ffffL) }
            request.modelId?.let { put("model", it.take(160)) }
            put("reference_uris", JsonArray(request.referenceUris.map(::JsonPrimitive)))
        }
    }

    private fun dimensionsForAspect(aspectRatio: String, longEdge: Int = 1024): Pair<Int, Int> {
        val parts = aspectRatio.split(':')
        val ratioWidth = parts.getOrNull(0)?.toFloatOrNull()?.takeIf { it > 0f } ?: 1f
        val ratioHeight = parts.getOrNull(1)?.toFloatOrNull()?.takeIf { it > 0f } ?: 1f
        return if (ratioWidth >= ratioHeight) {
            longEdge to (longEdge * ratioHeight / ratioWidth).toInt().coerceAtLeast(256)
        } else {
            (longEdge * ratioWidth / ratioHeight).toInt().coerceAtLeast(256) to longEdge
        }
    }

    private fun parseImageState(raw: String): GenerationState {
        require(raw.isNotBlank()) { "Image gateway returned an empty response." }
        val o = json.parseToJsonElement(raw).jsonObject
        val id = o["id"]?.jsonPrimitive?.content ?: error("Missing image generation id.")
        requireValidJobId(id)
        val dataUrl = o["dataUrl"]?.jsonPrimitive?.content ?: error("Missing generated image data.")
        require(dataUrl.length <= MAX_IMAGE_DATA_URL_CHARS) { "Generated image response exceeds the configured size limit." }
        val mime = o["mimeType"]?.jsonPrimitive?.content?.lowercase() ?: "image/png"
        require(mime in SUPPORTED_IMAGE_MIME_TYPES && dataUrl.startsWith("data:$mime;base64,")) {
            "Generated image MIME type or data URL is invalid."
        }
        val provider = o["provider"]?.jsonPrimitive?.content ?: "unknown-provider"
        val model = o["model"]?.jsonPrimitive?.content ?: "unknown-model"
        val seed = o["seed"]?.jsonPrimitive?.content ?: "n/a"
        val salt = o["variationSalt"]?.jsonPrimitive?.content ?: "n/a"
        val mpak7Key = o["mpak7Key"]?.jsonPrimitive?.content
        val cacheWarning = o["cacheWarning"]?.jsonPrimitive?.content
        val ignored = o["ignoredParameters"]?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty()
        val applied = o["appliedParameters"]?.jsonObject?.keys?.joinToString(", ").orEmpty()
        val finishReason = o["finishReason"]?.jsonPrimitive?.content
        val diagnostics = buildString {
            append("Provider: ").append(provider).append(" / ").append(model)
            append(" · seed ").append(seed).append(" · variation ").append(salt)
            if (applied.isNotBlank()) append(" · applied: ").append(applied)
            if (ignored.isNotEmpty()) append(" · unsupported: ").append(ignored.joinToString(", "))
            if (!finishReason.isNullOrBlank()) append(" · finish: ").append(finishReason)
            if (!mpak7Key.isNullOrBlank()) append(" · MPAK7: ").append(mpak7Key)
            if (!cacheWarning.isNullOrBlank()) append(" · cache warning: ").append(cacheWarning)
        }
        return GenerationState.Completed(id, dataUrl, mime, diagnostics)
    }

    override suspend fun poll(jobId: String): GenerationState = withContext(Dispatchers.IO) {
        requireValidJobId(jobId)
        parseState(execute("GET", "/v1/generations/$jobId", null), jobId)
    }

    override suspend fun cancel(jobId: String): Boolean = withContext(Dispatchers.IO) {
        requireValidJobId(jobId)
        execute("DELETE", "/v1/generations/$jobId", null)
        true
    }

    private fun execute(method: String, path: String, body: String?): String {
        require(path in API_PATHS || path.matches(Regex("/v1/generations/[A-Za-z0-9._-]{1,160}"))) {
            "Unsupported gateway path."
        }
        val root = validateBaseUrl(baseUrl)
        val endpoint = root.resolve(path).toURL()
        val connection = endpoint.openConnection() as HttpURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.requestMethod = method
            connection.connectTimeout = CONNECT_TIMEOUT_MS
            connection.readTimeout = if (path == "/api/images/generate") IMAGE_READ_TIMEOUT_MS else READ_TIMEOUT_MS
            connection.setRequestProperty("Accept", "application/json")
            if (bearerToken.isNotBlank()) {
                require(bearerToken.length <= MAX_TOKEN_CHARS &&
                    bearerToken.none { it == '\r' || it == '\n' }) { "Gateway token is invalid." }
                connection.setRequestProperty("Authorization", "Bearer $bearerToken")
            }
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val code = connection.responseCode
            require(code !in 300..399) { "Gateway redirects are not followed for credential safety." }
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val responseLimit = if (path == "/api/images/generate") MAX_IMAGE_RESPONSE_BYTES else MAX_RESPONSE_BYTES
            val response = stream?.use { readBounded(it, responseLimit) }.orEmpty()
            if (code !in 200..299) error("Gateway HTTP $code: ${response.take(500)}")
            return response
        } finally {
            connection.disconnect()
        }
    }

    private fun parseState(raw: String, fallbackId: String?): GenerationState {
        require(raw.isNotBlank()) { "Gateway returned an empty response." }
        val o = json.parseToJsonElement(raw).jsonObject
        val id = o["id"]?.jsonPrimitive?.content ?: fallbackId ?: error("Missing job id.")
        requireValidJobId(id)
        return when (o["status"]?.jsonPrimitive?.content?.lowercase()) {
            "queued", "pending" -> GenerationState.Queued(id)
            "running", "processing" -> GenerationState.Running(
                id, o["progress"]?.jsonPrimitive?.intOrNull?.coerceIn(0, 100)
            )
            "completed", "succeeded", "success" -> {
                val output = o["output_url"]?.jsonPrimitive?.content ?: error("Missing output_url.")
                validateOutputUrl(output)
                GenerationState.Completed(
                    id, output,
                    o["mime_type"]?.jsonPrimitive?.content?.take(128) ?: "application/octet-stream"
                )
            }
            "failed", "error", "cancelled" -> GenerationState.Failed(
                id, o["error"]?.jsonPrimitive?.content?.take(500) ?: "Generation failed.", true
            )
            else -> error("Unsupported gateway job status.")
        }
    }

    private fun validateOutputUrl(value: String) {
        val uri = runCatching { URI(value) }.getOrNull() ?: error("Gateway output URL is invalid.")
        val scheme = uri.scheme?.lowercase()
        val host = uri.host?.lowercase()
        require(uri.userInfo == null && !host.isNullOrBlank() &&
            (scheme == "https" || (scheme == "http" && host != null && isApprovedLocalHost(host)))) {
            "Gateway output must use HTTPS, or an approved local development host."
        }
    }

    private fun validateBaseUrl(value: String): URI {
        val uri = runCatching { URI(value.trim()) }.getOrNull()
            ?: throw IllegalArgumentException("Gateway URL is invalid.")
        val scheme = uri.scheme?.lowercase()
        val host = uri.host?.lowercase()
        require(!host.isNullOrBlank() && uri.userInfo == null &&
            uri.query == null && uri.fragment == null &&
            (uri.path.isNullOrEmpty() || uri.path == "/")) {
            "Gateway URL must be an origin without credentials, path, query, or fragment."
        }
        require(scheme == "https" || (scheme == "http" && host != null && isApprovedLocalHost(host))) {
            "Use HTTPS for remote gateways; HTTP is restricted to approved local development hosts."
        }
        return uri
    }

    private fun isApprovedLocalHost(host: String): Boolean {
        val normalized = host.removePrefix("[").removeSuffix("]").lowercase()
        if (normalized in LOCAL_HTTP_HOSTS) return true
        val octets = normalized.split(".").mapNotNull { it.toIntOrNull() }
        if (octets.size != 4 || octets.any { it !in 0..255 }) return false
        return octets[0] == 10 ||
            (octets[0] == 172 && octets[1] in 16..31) ||
            (octets[0] == 192 && octets[1] == 168)
    }

    private fun requireValidJobId(jobId: String) {
        require(jobId.matches(Regex("[A-Za-z0-9._-]{1,160}"))) { "Invalid job ID." }
    }

    private fun readBounded(input: java.io.InputStream, limit: Int): String {
        val output = ByteArrayOutputStream(minOf(limit, 8_192))
        val buffer = ByteArray(8_192)
        var total = 0
        while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            total += count
            require(total <= limit) { "Gateway response exceeds the configured size limit." }
            output.write(buffer, 0, count)
        }
        return output.toString(Charsets.UTF_8.name())
    }

    companion object {
        private const val CONNECT_TIMEOUT_MS = 12_000
        private const val READ_TIMEOUT_MS = 25_000
        private const val IMAGE_READ_TIMEOUT_MS = 120_000
        private const val MAX_PROMPT_CHARS = 8_192
        private const val MAX_REFERENCE_URIS = 8
        private const val MAX_REQUEST_BYTES = 128 * 1_024
        private const val MAX_RESPONSE_BYTES = 256 * 1_024
        private const val MAX_IMAGE_RESPONSE_BYTES = 18 * 1_024 * 1_024
        private const val MAX_IMAGE_DATA_URL_CHARS = 17 * 1_024 * 1_024
        private val SUPPORTED_IMAGE_MIME_TYPES = setOf("image/png", "image/jpeg", "image/webp", "image/svg+xml")
        private const val MAX_TOKEN_CHARS = 4_096
        private val API_PATHS = setOf("/v1/generations", "/api/images/generate")
        private val LOCAL_HTTP_HOSTS = setOf("127.0.0.1", "localhost", "::1", "10.0.2.2")
    }
}
