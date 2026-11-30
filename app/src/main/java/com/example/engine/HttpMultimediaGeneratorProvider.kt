package com.example.engine

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import java.net.HttpURLConnection
import java.net.URL

/** Async REST adapter for a user-owned MUNGIL gateway. API keys stay in memory only. */
class HttpMultimediaGeneratorProvider(
    private val baseUrl: String,
    private val bearerToken: String,
    override val descriptor: GeneratorProvider
) : MultimediaGeneratorProvider {
    private val json = Json { ignoreUnknownKeys = true; explicitNulls = false }

    override suspend fun submit(request: MediaGenerationRequest): GenerationState = withContext(Dispatchers.IO) {
        require(request.prompt.isNotBlank()) { "Prompt cannot be empty." }
        val payload = buildJsonObject {
            put("kind", request.kind.name.lowercase())
            put("mode", request.mode.name.lowercase())
            put("prompt", request.prompt)
            put("negative_prompt", request.negativePrompt)
            put("aspect_ratio", request.aspectRatio)
            request.durationSeconds?.let { put("duration_seconds", it) }
            request.seed?.let { put("seed", it) }
            request.modelId?.let { put("model", it) }
            put("reference_uris", JsonArray(request.referenceUris.map(::JsonPrimitive)))
        }
        parseState(execute("POST", "/v1/generations", payload.toString()), null)
    }

    override suspend fun poll(jobId: String): GenerationState = withContext(Dispatchers.IO) {
        require(jobId.matches(Regex("[A-Za-z0-9._-]{1,160}"))) { "Invalid job ID." }
        parseState(execute("GET", "/v1/generations/$jobId", null), jobId)
    }

    override suspend fun cancel(jobId: String): Boolean = withContext(Dispatchers.IO) {
        require(jobId.matches(Regex("[A-Za-z0-9._-]{1,160}"))) { "Invalid job ID." }
        execute("DELETE", "/v1/generations/$jobId", null)
        true
    }

    private fun execute(method: String, path: String, body: String?): String {
        val root = baseUrl.trim().trimEnd('/')
        require(root.startsWith("https://") || root.startsWith("http://10.0.2.2") || root.startsWith("http://127.0.0.1")) {
            "Use HTTPS for remote gateways; HTTP is restricted to local development."
        }
        val c = URL(root + path).openConnection() as HttpURLConnection
        try {
            c.requestMethod = method
            c.connectTimeout = 12000
            c.readTimeout = 25000
            c.setRequestProperty("Accept", "application/json")
            if (bearerToken.isNotBlank()) c.setRequestProperty("Authorization", "Bearer $bearerToken")
            if (body != null) {
                c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val code = c.responseCode
            val stream = if (code in 200..299) c.inputStream else c.errorStream
            val response = stream?.bufferedReader()?.use { it.readText().take(256000) }.orEmpty()
            if (code !in 200..299) error("Gateway HTTP $code: ${response.take(500)}")
            return response
        } finally { c.disconnect() }
    }

    private fun parseState(raw: String, fallbackId: String?): GenerationState {
        val o = json.parseToJsonElement(raw).jsonObject
        val id = o["id"]?.jsonPrimitive?.content ?: fallbackId ?: error("Missing job id.")
        return when (o["status"]?.jsonPrimitive?.content?.lowercase()) {
            "queued", "pending" -> GenerationState.Queued(id)
            "running", "processing" -> GenerationState.Running(id, o["progress"]?.jsonPrimitive?.intOrNull?.coerceIn(0, 100))
            "completed", "succeeded", "success" -> GenerationState.Completed(
                id, o["output_url"]?.jsonPrimitive?.content ?: error("Missing output_url."),
                o["mime_type"]?.jsonPrimitive?.content ?: "application/octet-stream"
            )
            "failed", "error", "cancelled" -> GenerationState.Failed(id, o["error"]?.jsonPrimitive?.content ?: "Generation failed.", true)
            else -> error("Unsupported gateway job status.")
        }
    }
}
