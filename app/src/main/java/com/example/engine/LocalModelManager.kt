package com.example.engine

import android.content.Context
import android.os.StatFs
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext

data class LocalModelArtifact(
    val id: String,
    val url: String,
    val expectedSha256: String,
    val expectedBytes: Long,
    val license: String,
    val revision: String,
    val maxBytes: Long = 1_200_000_000L,
    val allowedHosts: Set<String> = setOf("huggingface.co", "hf.co")
) {
    init {
        require(id.matches(Regex("[A-Za-z0-9._-]{1,80}"))) { "Model id is invalid." }
        require(url.startsWith("https://") && url.length <= 2_048) { "Model URL must use HTTPS." }
        val sourceUri = java.net.URI(url)
        require(sourceUri.scheme == "https" && sourceUri.userInfo == null &&
            sourceUri.query == null && sourceUri.fragment == null &&
            (sourceUri.port == -1 || sourceUri.port == 443)) {
            "Model source URL must be a clean HTTPS URL without credentials, query, or fragment."
        }
        require(expectedSha256.matches(Regex("[a-fA-F0-9]{64}"))) { "A SHA-256 checksum is required." }
        require(expectedBytes in 1..maxBytes && maxBytes <= 1_500_000_000L) { "Model size exceeds the mobile download policy." }
        require(license.isNotBlank() && license.lowercase() != "unknown" && license.length <= 128) {
            "A reviewed model license is required."
        }
        require(revision.matches(Regex("[a-fA-F0-9]{40}")) && url.contains("/resolve/$revision/")) {
            "Model URL must be pinned to the same immutable 40-character revision."
        }
        require(allowedHosts.isNotEmpty() && allowedHosts.size <= 8 &&
            allowedHosts.all { it.matches(Regex("[A-Za-z0-9.-]{1,128}")) && !it.startsWith(".") }) {
            "Model download host allowlist is invalid."
        }
        val initialHost = URL(url).host.lowercase()
        require(allowedHosts.any { initialHost == it || initialHost.endsWith(".$it") }) {
            "Model URL host is not in the trusted allowlist."
        }
    }
}

data class ModelDownloadProgress(val receivedBytes: Long, val totalBytes: Long) {
    val fraction: Float get() = if (totalBytes <= 0) 0f else (receivedBytes.toDouble() / totalBytes).toFloat().coerceIn(0f, 1f)
}

/**
 * Downloads only user-selected HTTPS artifacts into app-private storage.
 * A model becomes visible only after exact byte-count and SHA-256 verification.
 */
class LocalModelManager(context: Context) {
    private val modelDir = File(context.applicationContext.filesDir, "local-models").apply {
        if (!exists()) mkdirs()
    }

    suspend fun ensureModel(
        artifact: LocalModelArtifact,
        onProgress: (ModelDownloadProgress) -> Unit = {}
    ): File {
        val callerJob = currentCoroutineContext()[Job]
        return withContext(Dispatchers.IO) {
        require(modelDir.isDirectory && modelDir.canWrite()) { "Private model storage is unavailable." }
        val target = File(modelDir, "${artifact.id}.gguf")
        if (target.isFile && target.length() == artifact.expectedBytes &&
            sha256(target) == artifact.expectedSha256.lowercase()) return@withContext target
        if (target.exists()) target.delete()

        val available = StatFs(modelDir.absolutePath).availableBytes
        val required = (artifact.expectedBytes * 1.12).toLong() + MIN_FREE_AFTER_DOWNLOAD
        require(available >= required) { "Insufficient free storage for this model." }

        val temp = File(modelDir, "${artifact.id}.download")
        if (temp.exists()) temp.delete()
        try {
            downloadHttps(artifact, temp, onProgress) { callerJob?.ensureActive() }
            require(temp.length() == artifact.expectedBytes) { "Downloaded model size does not match the manifest." }
            require(sha256(temp) == artifact.expectedSha256.lowercase()) { "Model SHA-256 verification failed." }
            if (target.exists() && !target.delete()) error("Could not replace the previous model file.")
            check(temp.renameTo(target)) { "Could not atomically publish the verified model." }
            target
        } catch (error: Exception) {
            temp.delete()
            throw error
        }
        }
    }

    fun findVerifiedModel(artifact: LocalModelArtifact): File? {
        val file = File(modelDir, "${artifact.id}.gguf")
        return file.takeIf {
            it.isFile && it.length() == artifact.expectedBytes &&
                runCatching { sha256(it) == artifact.expectedSha256.lowercase() }.getOrDefault(false)
        }
    }

    fun deleteModel(id: String): Boolean {
        require(id.matches(Regex("[A-Za-z0-9._-]{1,80}")))
        val file = File(modelDir, "$id.gguf")
        val temp = File(modelDir, "$id.download")
        val modelDeleted = !file.exists() || file.delete()
        val tempDeleted = !temp.exists() || temp.delete()
        return modelDeleted && tempDeleted
    }

    private fun downloadHttps(
        artifact: LocalModelArtifact,
        destination: File,
        onProgress: (ModelDownloadProgress) -> Unit,
        checkActive: () -> Unit
    ) {
        var current = URL(artifact.url)
        var connection: HttpURLConnection? = null
        try {
            repeat(MAX_REDIRECTS + 1) { redirect ->
                require(current.protocol.equals("https", ignoreCase = true)) { "Redirected model URL must remain HTTPS." }
                val host = current.host.lowercase()
                require(artifact.allowedHosts.any { host == it || host.endsWith(".$it") }) {
                    "Model redirect host is not in the trusted allowlist."
                }
                connection = (current.openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = false
                    connectTimeout = 15_000
                    readTimeout = 60_000
                    useCaches = false
                    setRequestProperty("Accept", "application/octet-stream")
                    setRequestProperty("User-Agent", "MUNGIL-LocalModelManager/1")
                }
                val status = connection!!.responseCode
                if (status in 300..399) {
                    val location = connection!!.getHeaderField("Location")
                        ?: error("Model server returned a redirect without a destination.")
                    require(redirect < MAX_REDIRECTS) { "Too many model download redirects." }
                    current = URL(current, location)
                    connection!!.disconnect()
                    connection = null
                } else {
                    require(status == HttpURLConnection.HTTP_OK) { "Model download failed with HTTP $status." }
                    val length = connection!!.contentLengthLong
                    require(length <= 0L || length == artifact.expectedBytes) { "Server model size differs from the pinned manifest." }
                    BufferedInputStream(connection!!.inputStream).use { input ->
                        FileOutputStream(destination).use { output ->
                            val buffer = ByteArray(64 * 1024)
                            var total = 0L
                            while (true) {
                                checkActive()
                                val count = input.read(buffer)
                                if (count < 0) break
                                total += count
                                require(total <= artifact.maxBytes && total <= artifact.expectedBytes) {
                                    "Model download exceeded the allowed byte limit."
                                }
                                output.write(buffer, 0, count)
                                if (total % PROGRESS_INTERVAL < buffer.size) {
                                    onProgress(ModelDownloadProgress(total, artifact.expectedBytes))
                                }
                            }
                            output.fd.sync()
                            require(total == artifact.expectedBytes) { "Model download ended before the expected byte count." }
                            onProgress(ModelDownloadProgress(total, artifact.expectedBytes))
                        }
                    }
                    return
                }
            }
            error("Model download did not complete.")
        } finally {
            connection?.disconnect()
        }
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().buffered(64 * 1024).use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    companion object {
        private const val MAX_REDIRECTS = 5
        private const val MIN_FREE_AFTER_DOWNLOAD = 128L * 1024L * 1024L
        private const val PROGRESS_INTERVAL = 4L * 1024L * 1024L
    }
}
