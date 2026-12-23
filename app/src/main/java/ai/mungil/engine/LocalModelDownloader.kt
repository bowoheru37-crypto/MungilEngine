package ai.mungil.engine

import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.security.MessageDigest
import java.util.Properties
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext

data class LocalModelDownloadSpec(
    val modelId: String,
    val sourceUrl: String,
    val license: String,
    val revision: String? = null,
    val quantization: String? = null,
    val publisherSha256: String? = null,
    val runtimeCompatibility: String = "llama.cpp/gguf"
)

data class LocalModelDownloadProgress(val downloadedBytes: Long, val totalBytes: Long)

/**
 * Resumable HTTPS downloader for the existing LocalModelStore.
 *
 * Downloads are staged outside the selectable model manifest. A completed file
 * is imported through LocalModelStore, which performs GGUF and SHA-256 checks
 * and atomically publishes the final model record. No native runtime is started
 * by this class.
 */
class LocalModelDownloader(
    private val store: LocalModelStore,
    private val stagingDirectory: File,
    private val maxDownloadBytes: Long = LocalModelStore.DEFAULT_MAX_MODEL_BYTES,
    private val minimumFreeBytes: Long = LocalModelStore.DEFAULT_MINIMUM_FREE_BYTES,
    private val connectionFactory: (URL) -> HttpURLConnection = {
        it.openConnection() as HttpURLConnection
    }
) {
    private val mutex = Mutex()

    init {
        require(maxDownloadBytes in 1L..LocalModelStore.MAX_SUPPORTED_MODEL_BYTES)
        require(minimumFreeBytes >= 0L)
        if (!stagingDirectory.exists() && !stagingDirectory.mkdirs()) {
            throw IOException("Unable to create private model download directory.")
        }
        if (!stagingDirectory.isDirectory) throw IOException("Model download path is not a directory.")
    }

    suspend fun download(
        spec: LocalModelDownloadSpec,
        onProgress: (LocalModelDownloadProgress) -> Unit = {}
    ): LocalModelRecord = withContext(Dispatchers.IO) {
        mutex.lock()
        try {
            val source = validateSource(spec.sourceUrl)
            require(spec.license.isNotBlank() && spec.license.length <= 128 && spec.license.none { it.isISOControl() }) {
                "Model license is invalid."
            }
            require(spec.revision == null || spec.revision.length in 1..128 && spec.revision.none { it.isISOControl() }) {
                "Model revision is invalid."
            }
            require(spec.quantization == null || spec.quantization.matches(Regex("[A-Za-z0-9_.+-]{1,32}"))) {
                "Model quantization is invalid."
            }
            require(spec.publisherSha256 == null || spec.publisherSha256.matches(Regex("[a-fA-F0-9]{64}"))) {
                "Publisher SHA-256 is invalid."
            }
            require(spec.runtimeCompatibility.isNotBlank() && spec.runtimeCompatibility.length <= 128) {
                "Runtime compatibility metadata is invalid."
            }

            val existing = store.findModel(spec.modelId)
            if (existing != null) {
                if (store.verifyModel(spec.modelId)) return@withContext existing
                throw IOException("A model with this identifier exists but failed integrity verification.")
            }

            val key = sha256(spec.modelId.toByteArray(Charsets.UTF_8)).take(32)
            val partial = File(stagingDirectory, "$key.gguf.part")
            val metadata = File(stagingDirectory, "$key.properties")
            val properties = readMetadata(metadata)

            if (properties.getProperty("url") != spec.sourceUrl) {
                partial.delete()
                metadata.delete()
                properties.clear()
            }

            val context = currentCoroutineContext()
            var offset = partial.takeIf { it.isFile }?.length() ?: 0L
            val etag = properties.getProperty("etag")?.takeIf { it.isNotBlank() && !it.startsWith("W/", ignoreCase = true) }
            var expectedTotal = properties.getProperty("total")?.toLongOrNull()

            // Recover a fully downloaded staging file after process death without
            // issuing another network request.
            if (offset > 0L && expectedTotal != null && offset == expectedTotal) {
                return@withContext importCompleted(spec, partial, metadata)
            }

            // Resume only with a server validator. Without one, restart from
            // byte zero rather than risk concatenating different model revisions.
            if (offset > 0L && etag.isNullOrBlank()) {
                partial.delete()
                metadata.delete()
                offset = 0L
                expectedTotal = null
            }

            val connection = openValidatedConnection(source, offset, etag)
            try {
                val status = connection.responseCode
                if (status !in setOf(HttpURLConnection.HTTP_OK, HttpURLConnection.HTTP_PARTIAL)) {
                    throw IOException("Model server returned HTTP $status.")
                }

                val responseEtag = connection.getHeaderField("ETag")?.takeIf { it.isNotBlank() && !it.startsWith("W/", ignoreCase = true) }
                if (status == HttpURLConnection.HTTP_PARTIAL) {
                    val range = parseContentRange(connection.getHeaderField("Content-Range"))
                    if (offset <= 0L || range.first != offset || range.second != range.third - 1L) {
                        throw IOException("Model server returned an invalid resume range.")
                    }
                    if (expectedTotal != null && expectedTotal != range.third) {
                        partial.delete()
                        metadata.delete()
                        throw IOException("Model size changed during resume; retry the download.")
                    }
                    if (etag != null && responseEtag != etag) {
                        partial.delete()
                        metadata.delete()
                        throw IOException("Model revision changed during resume; retry the download.")
                    }
                    expectedTotal = range.third
                } else {
                    // A server that ignores Range returns the complete object.
                    // Replace the old partial instead of appending duplicate bytes.
                    offset = 0L
                    expectedTotal = connection.getHeaderField("Content-Length")?.toLongOrNull()
                }

                val total = expectedTotal ?: throw IOException("Model server did not provide a bounded content length.")
                if (total <= 0L || total > maxDownloadBytes) {
                    throw IOException("Model exceeds the configured download size limit.")
                }
                if (partial.length() > total) {
                    partial.delete()
                    throw IOException("Existing partial model is larger than the server object.")
                }
                if (total > (Long.MAX_VALUE - minimumFreeBytes) / 2L) {
                    throw IOException("Required model storage exceeds the supported size range.")
                }
                val requiredFree = total * 2L + minimumFreeBytes
                if (stagingDirectory.usableSpace < requiredFree) {
                    throw IOException("Insufficient free storage for download and atomic model import.")
                }

                writeMetadata(metadata, spec.sourceUrl, responseEtag, total)
                FileOutputStream(partial, offset > 0L).use { output ->
                    try {
                        connection.inputStream.use { input ->
                            val buffer = ByteArray(COPY_BUFFER_BYTES)
                            var downloaded = offset
                            onProgress(LocalModelDownloadProgress(downloaded, total))
                            while (true) {
                                context.ensureActive()
                                val count = input.read(buffer)
                                if (count < 0) break
                                if (count == 0) continue
                                downloaded += count.toLong()
                                if (downloaded > total || downloaded > maxDownloadBytes) {
                                    throw IOException("Model response exceeded its declared size.")
                                }
                                output.write(buffer, 0, count)
                                onProgress(LocalModelDownloadProgress(downloaded, total))
                            }
                        }
                    } finally {
                        // Preserve a resumable prefix even when cancellation or
                        // a network read failure exits the transfer loop.
                        output.fd.sync()
                    }
                }

                if (!partial.isFile || partial.length() != total) {
                    throw IOException("Model download was interrupted; the partial file is retained for resume.")
                }
                importCompleted(spec, partial, metadata)
            } finally {
                connection.disconnect()
            }
        } finally {
            mutex.unlock()
        }
    }

    private suspend fun importCompleted(
        spec: LocalModelDownloadSpec,
        partial: File,
        metadata: File
    ): LocalModelRecord {
        val record = store.importGguf(
            sourceStream = FileInputStream(partial),
            modelId = spec.modelId,
            source = spec.sourceUrl,
            revision = spec.revision,
            quantization = spec.quantization,
            license = spec.license,
            publisherSha256 = spec.publisherSha256,
            runtimeCompatibility = spec.runtimeCompatibility
        )
        if (!partial.delete()) throw IOException("Model imported but the staging file could not be removed.")
        metadata.delete()
        return record
    }

    private fun openValidatedConnection(
        initial: URI,
        offset: Long,
        etag: String?
    ): HttpURLConnection {
        var current = initial
        repeat(MAX_REDIRECTS + 1) { hop ->
            validateAllowedHost(current)
            val connection = connectionFactory(URL(current.toString()))
            try {
                connection.instanceFollowRedirects = false
                connection.connectTimeout = CONNECT_TIMEOUT_MS
                connection.readTimeout = READ_TIMEOUT_MS
                connection.requestMethod = "GET"
                connection.setRequestProperty("Accept", "application/octet-stream")
                connection.setRequestProperty("Accept-Encoding", "identity")
                connection.setRequestProperty("User-Agent", "MungilEngine-LocalModel/1")
                if (offset > 0L) {
                    connection.setRequestProperty("Range", "bytes=$offset-")
                    if (!etag.isNullOrBlank()) connection.setRequestProperty("If-Range", etag)
                }

                val status = connection.responseCode
                if (status in REDIRECT_CODES) {
                    val location = connection.getHeaderField("Location")
                        ?: throw IOException("Model redirect omitted its Location header.")
                    val next = current.resolve(location)
                    if (hop == MAX_REDIRECTS) throw IOException("Model download exceeded the redirect limit.")
                    validateAllowedHost(next)
                    connection.disconnect()
                    current = next
                } else {
                    return connection
                }
            } catch (error: Exception) {
                connection.disconnect()
                throw error
            }
        }
        throw IOException("Model download redirect limit exceeded.")
    }

    private fun validateSource(value: String): URI {
        require(value.length <= MAX_URL_LENGTH && value.none { it.isISOControl() }) {
            "Model download URL is invalid."
        }
        val uri = try { URI(value) } catch (_: Exception) {
            throw IllegalArgumentException("Model download URL is invalid.")
        }
        require(uri.scheme == "https" && uri.userInfo == null && uri.host != null &&
            uri.query == null && uri.fragment == null) {
            "Model downloads require a credential-free HTTPS model URL without query or fragment."
        }
        validateAllowedHost(uri)
        return uri
    }

    private fun validateAllowedHost(uri: URI) {
        val host = uri.host?.lowercase()
        if (uri.scheme != "https" || host == null || host !in ALLOWED_HOSTS ||
            uri.userInfo != null || uri.port !in setOf(-1, 443) || uri.fragment != null) {
            throw IOException("Model download redirect host is not allowlisted.")
        }
    }

    private fun parseContentRange(value: String?): Triple<Long, Long, Long> {
        val match = value?.let { CONTENT_RANGE.matchEntire(it) }
            ?: throw IOException("Model server returned an invalid Content-Range.")
        val start = match.groupValues[1].toLongOrNull()
            ?: throw IOException("Model server returned an invalid Content-Range.")
        val end = match.groupValues[2].toLongOrNull()
            ?: throw IOException("Model server returned an invalid Content-Range.")
        val total = match.groupValues[3].toLongOrNull()
            ?: throw IOException("Model server returned an invalid Content-Range.")
        if (start < 0L || end < start || total <= end) throw IOException("Model server returned an invalid Content-Range.")
        return Triple(start, end, total)
    }

    private fun readMetadata(file: File): Properties {
        val properties = Properties()
        if (!file.isFile || file.length() > MAX_METADATA_BYTES) return properties
        try {
            FileInputStream(file).use(properties::load)
        } catch (_: Exception) {
            file.delete()
        }
        return properties
    }

    private fun writeMetadata(file: File, url: String, etag: String?, total: Long) {
        val properties = Properties().apply {
            setProperty("url", url)
            setProperty("etag", etag.orEmpty())
            setProperty("total", total.toString())
        }
        FileOutputStream(file).use {
            properties.store(it, "MungilEngine resumable GGUF download")
            it.fd.sync()
        }
    }

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    companion object {
        private const val COPY_BUFFER_BYTES = 64 * 1024
        private const val MAX_URL_LENGTH = 2_048
        private const val MAX_METADATA_BYTES = 8 * 1024L
        private const val MAX_REDIRECTS = 5
        private const val CONNECT_TIMEOUT_MS = 15_000
        private const val READ_TIMEOUT_MS = 30_000
        private val REDIRECT_CODES = setOf(301, 302, 303, 307, 308)
        private val CONTENT_RANGE = Regex("bytes (\\d+)-(\\d+)/(\\d+)")
        private val ALLOWED_HOSTS = setOf(
            "huggingface.co",
            "www.huggingface.co",
            "hf.co",
            "cdn-lfs.huggingface.co",
            "cdn-lfs-us-1.huggingface.co",
            "cas-bridge.xethub.hf.co",
            "cas-server.xethub.hf.co",
            "transfer.xethub.hf.co",
            "us.aws.cdn.hf.co"
        )
    }
}
