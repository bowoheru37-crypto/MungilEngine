package ai.mungil.engine

import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.URI
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/** Metadata persisted next to user-managed GGUF model files. */
@Serializable
data class LocalModelRecord(
    val id: String,
    val source: String,
    val revision: String?,
    val fileName: String,
    val format: String,
    val quantization: String?,
    val sizeBytes: Long,
    val license: String,
    val publisherSha256: String?,
    val sha256: String,
    val runtimeCompatibility: String,
    val importedAtEpochMs: Long
)

@Serializable
private data class LocalModelManifest(
    val schemaVersion: Int = 1,
    val models: List<LocalModelRecord> = emptyList()
)

/**
 * Private-file GGUF store. Pass an app-private directory (for Android,
 * Context.noBackupFilesDir/models). The store never accepts a caller-provided
 * destination path and never loads a model itself.
 */
class LocalModelStore(
    private val root: File,
    private val maxModelBytes: Long = DEFAULT_MAX_MODEL_BYTES,
    private val minimumFreeBytesAfterImport: Long = DEFAULT_MINIMUM_FREE_BYTES
) {
    private val lock = Any()
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    init {
        require(maxModelBytes in 1L..MAX_SUPPORTED_MODEL_BYTES) { "Model size limit is invalid." }
        require(minimumFreeBytesAfterImport >= 0L) { "Minimum free storage cannot be negative." }
        if (!root.exists() && !root.mkdirs()) throw IOException("Unable to create private model directory.")
        if (!root.isDirectory) throw IOException("Model storage path is not a directory.")
    }

    suspend fun listModels(): List<LocalModelRecord> = withContext(Dispatchers.IO) {
        synchronized(lock) { readManifest().models.toList() }
    }

    suspend fun findModel(modelId: String): LocalModelRecord? = withContext(Dispatchers.IO) {
        validateModelId(modelId)
        synchronized(lock) { readManifest().models.firstOrNull { it.id == modelId } }
    }

    /**
     * Imports a SAF/content-resolver stream into a temporary file, validates
     * GGUF magic/version and checksum, then atomically renames it into place.
     * The caller owns and closes the source stream.
     */
    suspend fun importGguf(
        sourceStream: InputStream,
        modelId: String,
        source: String,
        revision: String? = null,
        quantization: String? = null,
        license: String,
        publisherSha256: String? = null,
        runtimeCompatibility: String = "llama.cpp/gguf"
    ): LocalModelRecord = withContext(Dispatchers.IO) {
        validateModelId(modelId)
        validateSource(source)
        require(revision == null || revision.length in 1..128 && revision.none { it.isISOControl() }) {
            "Model revision is invalid."
        }
        require(quantization == null || quantization.matches(Regex("[A-Za-z0-9_.+-]{1,32}"))) {
            "Model quantization is invalid."
        }
        require(license.isNotBlank() && license.length <= 128 && license.none { it.isISOControl() }) {
            "Model license is required and must be bounded."
        }
        require(runtimeCompatibility.isNotBlank() && runtimeCompatibility.length <= 128) {
            "Runtime compatibility metadata is invalid."
        }
        val expectedHash = publisherSha256?.lowercase()
        require(expectedHash == null || SHA256_PATTERN.matches(expectedHash)) {
            "Publisher SHA-256 must contain exactly 64 hexadecimal characters."
        }

        val importContext = currentCoroutineContext()
        synchronized(lock) {
            val manifest = readManifest()
            require(manifest.models.none { it.id == modelId }) { "Model is already imported." }
            val fileName = "model-${sha256(modelId.toByteArray(Charsets.UTF_8)).take(24)}.gguf"
            val finalFile = File(root, fileName)
            val tempFile = File(root, ".$fileName.part")
            if (finalFile.exists() || tempFile.exists()) throw IOException("A model import with this identifier already exists.")
            if (root.usableSpace < minimumFreeBytesAfterImport) throw IOException("Insufficient free storage for model import.")

            var totalBytes = 0L
            val digest = MessageDigest.getInstance("SHA-256")
            try {
                sourceStream.use { input ->
                    FileOutputStream(tempFile).use { output ->
                        val buffer = ByteArray(COPY_BUFFER_BYTES)
                        while (true) {
                            importContext.ensureActive()
                            val count = input.read(buffer)
                            if (count < 0) break
                            if (count == 0) continue
                            totalBytes += count.toLong()
                            if (totalBytes > maxModelBytes) throw IOException("Model exceeds the configured size limit.")
                            if (root.usableSpace < minimumFreeBytesAfterImport) throw IOException("Insufficient free storage during model import.")
                            digest.update(buffer, 0, count)
                            output.write(buffer, 0, count)
                        }
                        output.fd.sync()
                    }
                }
                if (totalBytes < GGUF_HEADER_BYTES) throw IOException("File is too small to be a valid GGUF model.")
                validateGgufHeader(tempFile)
                val actualHash = digest.digest().joinToString("") { "%02x".format(it) }
                if (expectedHash != null && !constantTimeEquals(expectedHash, actualHash)) {
                    throw IOException("Model checksum does not match the publisher SHA-256.")
                }
                if (!tempFile.renameTo(finalFile)) throw IOException("Unable to finalize imported model atomically.")
                val record = LocalModelRecord(
                    id = modelId,
                    source = source,
                    revision = revision,
                    fileName = fileName,
                    format = "GGUF",
                    quantization = quantization,
                    sizeBytes = totalBytes,
                    license = license,
                    publisherSha256 = expectedHash,
                    sha256 = actualHash,
                    runtimeCompatibility = runtimeCompatibility,
                    importedAtEpochMs = System.currentTimeMillis()
                )
                try {
                    writeManifest(manifest.copy(models = manifest.models + record))
                } catch (error: Exception) {
                    finalFile.delete()
                    throw error
                }
                record
            } catch (error: Exception) {
                tempFile.delete()
                throw error
            }
        }
    }

    suspend fun verifyModel(modelId: String): Boolean = verifiedModelFile(modelId) != null

    /**
     * Returns a private model file only after manifest path, size, GGUF header,
     * and full SHA-256 integrity checks pass. The caller must not persist this path.
     */
    suspend fun verifiedModelFile(modelId: String): File? = withContext(Dispatchers.IO) {
        validateModelId(modelId)
        synchronized(lock) {
            val record = readManifest().models.firstOrNull { it.id == modelId } ?: return@synchronized null
            val file = resolveRecordFile(record) ?: return@synchronized null
            if (!file.isFile || file.length() != record.sizeBytes) return@synchronized null
            validateGgufHeader(file)
            if (!constantTimeEquals(sha256(FileInputStream(file)), record.sha256)) return@synchronized null
            file
        }
    }

    suspend fun deleteModel(modelId: String): Boolean = withContext(Dispatchers.IO) {
        validateModelId(modelId)
        synchronized(lock) {
            val manifest = readManifest()
            val record = manifest.models.firstOrNull { it.id == modelId } ?: return@synchronized false
            val updated = manifest.copy(models = manifest.models.filterNot { it.id == modelId })
            writeManifest(updated)
            val file = resolveRecordFile(record) ?: return@synchronized true
            if (file.exists() && !file.delete()) throw IOException("Manifest entry was removed but model file could not be deleted.")
            true
        }
    }

    private fun readManifest(): LocalModelManifest {
        val file = File(root, MANIFEST_FILE)
        val backup = File(root, ".$MANIFEST_FILE.bak")
        val staleTemp = File(root, ".$MANIFEST_FILE.tmp")
        staleTemp.delete()
        if (!file.exists() && backup.exists() && !backup.renameTo(file)) {
            throw IOException("Unable to recover the previous model manifest.")
        }
        if (file.exists()) backup.delete()
        if (!file.exists()) return LocalModelManifest()
        if (!file.isFile || file.length() > MAX_MANIFEST_BYTES) throw IOException("Model manifest is invalid or too large.")
        return try {
            json.decodeFromString<LocalModelManifest>(file.readText(Charsets.UTF_8)).also {
                if (it.schemaVersion != 1 || it.models.size > MAX_MODELS) throw IOException("Unsupported model manifest.")
                it.models.forEach { record ->
                    validateModelId(record.id)
                    if (record.format != "GGUF" || record.sizeBytes <= 0L || !SHA256_PATTERN.matches(record.sha256)) {
                        throw IOException("Model manifest contains invalid metadata.")
                    }
                    resolveRecordFile(record)
                }
            }
        } catch (error: IOException) {
            throw error
        } catch (error: Exception) {
            throw IOException("Unable to read model manifest.", error)
        }
    }

    private fun writeManifest(manifest: LocalModelManifest) {
        if (manifest.models.size > MAX_MODELS) throw IOException("Model catalog limit reached.")
        val temp = File(root, ".$MANIFEST_FILE.tmp")
        val target = File(root, MANIFEST_FILE)
        val backup = File(root, ".$MANIFEST_FILE.bak")
        try {
            FileOutputStream(temp).use { output ->
                output.write(json.encodeToString(manifest).toByteArray(Charsets.UTF_8))
                output.fd.sync()
            }
            if (backup.exists() && !backup.delete()) throw IOException("Unable to clear stale manifest backup.")
            val hadTarget = target.exists()
            if (hadTarget && !target.renameTo(backup)) throw IOException("Unable to stage current model manifest.")
            if (!temp.renameTo(target)) {
                if (hadTarget) backup.renameTo(target)
                throw IOException("Unable to finalize model manifest.")
            }
            backup.delete()
        } finally {
            temp.delete()
        }
    }

    private fun resolveRecordFile(record: LocalModelRecord): File? {
        if (!record.fileName.matches(Regex("model-[a-f0-9]{24}\\.gguf"))) {
            throw IOException("Model manifest contains an unsafe file name.")
        }
        val file = File(root, record.fileName)
        if (file.parentFile?.canonicalFile != root.canonicalFile) throw IOException("Model file escaped private storage.")
        return file
    }

    private fun validateGgufHeader(file: File) {
        FileInputStream(file).use { input ->
            val header = ByteArray(GGUF_HEADER_BYTES)
            var offset = 0
            while (offset < header.size) {
                val read = input.read(header, offset, header.size - offset)
                if (read < 0) throw IOException("GGUF header is truncated.")
                offset += read
            }
            if (header[0] != 'G'.code.toByte() || header[1] != 'G'.code.toByte() ||
                header[2] != 'U'.code.toByte() || header[3] != 'F'.code.toByte()) {
                throw IOException("Imported file is not a GGUF model.")
            }
            val version = ByteBuffer.wrap(header, 4, 4).order(ByteOrder.LITTLE_ENDIAN).int
            if (version !in 2..3) throw IOException("Unsupported GGUF version.")
        }
    }

    private fun validateModelId(value: String) {
        require(value.isNotBlank() && value.length <= 256 && value.none { it.isISOControl() }) {
            "Model identifier is invalid."
        }
        require(value.split('/').all { it.isNotBlank() && it != "." && it != ".." }) {
            "Model identifier contains an unsafe path segment."
        }
    }

    private fun validateSource(value: String) {
        require(value.length <= 2_048 && value.none { it.isISOControl() }) { "Model source is invalid." }
        if (value == "local-import") return
        val uri = try { URI(value) } catch (_: Exception) { throw IllegalArgumentException("Model source URI is invalid.") }
        require(uri.scheme == "https" && !uri.host.isNullOrBlank() && uri.userInfo == null &&
            uri.query == null && uri.fragment == null) {
            "Model source must be HTTPS or the local-import marker, without credentials, query, or fragment."
        }
    }

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    private fun sha256(input: InputStream): String {
        input.use {
            val digest = MessageDigest.getInstance("SHA-256")
            val buffer = ByteArray(COPY_BUFFER_BYTES)
            while (true) {
                val count = it.read(buffer)
                if (count < 0) break
                if (count > 0) digest.update(buffer, 0, count)
            }
            return digest.digest().joinToString("") { "%02x".format(it) }
        }
    }

    private fun constantTimeEquals(left: String, right: String): Boolean {
        if (left.length != right.length) return false
        var diff = 0
        for (index in left.indices) diff = diff or (left[index].code xor right[index].code)
        return diff == 0
    }

    companion object {
        const val DEFAULT_MAX_MODEL_BYTES = 2L * 1024L * 1024L * 1024L
        const val DEFAULT_MINIMUM_FREE_BYTES = 256L * 1024L * 1024L
        const val MAX_SUPPORTED_MODEL_BYTES = 8L * 1024L * 1024L * 1024L
        const val MAX_MODELS = 32
        const val MANIFEST_FILE = "models.json"
        private const val MAX_MANIFEST_BYTES = 256 * 1024L
        private const val COPY_BUFFER_BYTES = 64 * 1024
        private const val GGUF_HEADER_BYTES = 24
        private val SHA256_PATTERN = Regex("[a-f0-9]{64}")
    }
}
