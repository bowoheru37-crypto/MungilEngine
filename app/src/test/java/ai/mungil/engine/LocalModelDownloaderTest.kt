package ai.mungil.engine

import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.Properties
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlinx.coroutines.runBlocking
import java.util.concurrent.CancellationException

class LocalModelDownloaderTest {
    @Test
    fun downloadsAndPublishesOnlyVerifiedGguf() = runBlocking {
        val root = createTempDir(prefix = "mungil-download-test-")
        try {
            val bytes = validGguf()
            val connection = FakeConnection(
                URL(SOURCE),
                HttpURLConnection.HTTP_OK,
                bytes,
                mapOf("Content-Length" to bytes.size.toString(), "ETag" to "\"revision-1\"")
            )
            val store = LocalModelStore(File(root, "models"), minimumFreeBytesAfterImport = 0)
            val downloader = LocalModelDownloader(
                store,
                File(root, "staging"),
                minimumFreeBytes = 0,
                connectionFactory = { connection }
            )

            val record = downloader.download(
                LocalModelDownloadSpec(
                    modelId = MODEL_ID,
                    sourceUrl = SOURCE,
                    license = "Apache-2.0",
                    publisherSha256 = sha256(bytes)
                )
            )

            assertEquals(bytes.size.toLong(), record.sizeBytes)
            assertTrue(store.verifyModel(MODEL_ID))
            assertEquals(null, connection.requests["Range"])
            assertFalse(File(root, "staging").listFiles().orEmpty().any { it.name.endsWith(".part") })
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun resumesPartialTransferUsingRangeAndEtag() = runBlocking {
        val root = createTempDir(prefix = "mungil-download-resume-")
        try {
            val bytes = validGguf()
            val staging = File(root, "staging").apply { mkdirs() }
            val key = sha256(MODEL_ID.toByteArray(Charsets.UTF_8)).take(32)
            val partial = File(staging, "$key.gguf.part")
            partial.writeBytes(bytes.copyOfRange(0, 32))
            FileOutputStream(File(staging, "$key.properties")).use { output ->
                Properties().apply {
                    setProperty("url", SOURCE)
                    setProperty("etag", "\"revision-1\"")
                    setProperty("total", bytes.size.toString())
                }.store(output, null)
            }

            val connection = FakeConnection(
                URL(SOURCE),
                HttpURLConnection.HTTP_PARTIAL,
                bytes.copyOfRange(32, bytes.size),
                mapOf(
                    "Content-Range" to "bytes 32-63/64",
                    "Content-Length" to "32",
                    "ETag" to "\"revision-1\""
                )
            )
            val store = LocalModelStore(File(root, "models"), minimumFreeBytesAfterImport = 0)
            val downloader = LocalModelDownloader(
                store,
                staging,
                minimumFreeBytes = 0,
                connectionFactory = { connection }
            )

            val record = downloader.download(
                LocalModelDownloadSpec(MODEL_ID, SOURCE, "Apache-2.0")
            )

            assertEquals(64L, record.sizeBytes)
            assertEquals("bytes=32-", connection.requests["Range"])
            assertTrue(store.verifyModel(MODEL_ID))
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun rejectsRedirectToUntrustedOrPrivateHost() = runBlocking {
        val root = createTempDir(prefix = "mungil-download-redirect-")
        try {
            val connection = FakeConnection(
                URL(SOURCE),
                HttpURLConnection.HTTP_MOVED_TEMP,
                ByteArray(0),
                mapOf("Location" to "http://127.0.0.1/model.gguf")
            )
            val store = LocalModelStore(File(root, "models"), minimumFreeBytesAfterImport = 0)
            val downloader = LocalModelDownloader(
                store,
                File(root, "staging"),
                minimumFreeBytes = 0,
                connectionFactory = { connection }
            )

            try {
                downloader.download(LocalModelDownloadSpec(MODEL_ID, SOURCE, "Apache-2.0"))
                throw AssertionError("Expected redirect rejection")
            } catch (_: java.io.IOException) {
                // Expected: no connection is opened to the redirect target.
            }
            assertTrue(store.listModels().isEmpty())
            assertEquals(1, connection.disconnectCount)
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun checksumMismatchNeverPublishesModel() = runBlocking {
        val root = createTempDir(prefix = "mungil-download-checksum-")
        try {
            val bytes = validGguf()
            val connection = FakeConnection(
                URL(SOURCE),
                HttpURLConnection.HTTP_OK,
                bytes,
                mapOf("Content-Length" to bytes.size.toString(), "ETag" to "\"revision-1\"")
            )
            val store = LocalModelStore(File(root, "models"), minimumFreeBytesAfterImport = 0)
            val downloader = LocalModelDownloader(
                store,
                File(root, "staging"),
                minimumFreeBytes = 0,
                connectionFactory = { connection }
            )

            try {
                downloader.download(
                    LocalModelDownloadSpec(
                        MODEL_ID, SOURCE, "Apache-2.0",
                        publisherSha256 = "0".repeat(64)
                    )
                )
                throw AssertionError("Expected checksum mismatch")
            } catch (_: java.io.IOException) {
                // Expected.
            }
            assertTrue(store.listModels().isEmpty())
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun cancellationPersistsPrefixAndNextCallResumesIt() = runBlocking {
        val root = createTempDir(prefix = "mungil-download-cancel-")
        try {
            val bytes = validGguf()
            val first = FakeConnection(
                URL(SOURCE),
                HttpURLConnection.HTTP_OK,
                bytes,
                mapOf("Content-Length" to bytes.size.toString(), "ETag" to "\"revision-1\""),
                ChunkedInputStream(bytes, 32)
            )
            val second = FakeConnection(
                URL(SOURCE),
                HttpURLConnection.HTTP_PARTIAL,
                bytes.copyOfRange(32, bytes.size),
                mapOf(
                    "Content-Range" to "bytes 32-63/64",
                    "Content-Length" to "32",
                    "ETag" to "\"revision-1\""
                )
            )
            var connectionIndex = 0
            val store = LocalModelStore(File(root, "models"), minimumFreeBytesAfterImport = 0)
            val downloader = LocalModelDownloader(
                store,
                File(root, "staging"),
                minimumFreeBytes = 0,
                connectionFactory = { if (connectionIndex++ == 0) first else second }
            )
            val spec = LocalModelDownloadSpec(MODEL_ID, SOURCE, "Apache-2.0")

            try {
                downloader.download(spec) { progress ->
                    if (progress.downloadedBytes >= 32L) throw CancellationException("test cancellation")
                }
                throw AssertionError("Expected cancellation")
            } catch (_: CancellationException) {
                // Expected: the downloaded prefix remains staged and resumable.
            }

            val key = sha256(MODEL_ID.toByteArray(Charsets.UTF_8)).take(32)
            assertEquals(32L, File(root, "staging/$key.gguf.part").length())
            val record = downloader.download(spec)
            assertEquals(64L, record.sizeBytes)
            assertEquals("bytes=32-", second.requests["Range"])
            assertTrue(store.verifyModel(MODEL_ID))
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun interruptedSocketPersistsPrefixAndResumesOnRetry() = runBlocking {
        val root = createTempDir(prefix = "mungil-download-interrupt-")
        try {
            val bytes = validGguf()
            val first = FakeConnection(
                URL(SOURCE),
                HttpURLConnection.HTTP_OK,
                bytes,
                mapOf("Content-Length" to bytes.size.toString(), "ETag" to "\"revision-1\""),
                FailingAfterChunkInputStream(bytes, 32)
            )
            val second = FakeConnection(
                URL(SOURCE),
                HttpURLConnection.HTTP_PARTIAL,
                bytes.copyOfRange(32, bytes.size),
                mapOf(
                    "Content-Range" to "bytes 32-63/64",
                    "Content-Length" to "32",
                    "ETag" to "\"revision-1\""
                )
            )
            var connectionIndex = 0
            val store = LocalModelStore(File(root, "models"), minimumFreeBytesAfterImport = 0)
            val downloader = LocalModelDownloader(
                store,
                File(root, "staging"),
                minimumFreeBytes = 0,
                connectionFactory = { if (connectionIndex++ == 0) first else second }
            )
            val spec = LocalModelDownloadSpec(MODEL_ID, SOURCE, "Apache-2.0")

            try {
                downloader.download(spec)
                throw AssertionError("Expected simulated network interruption")
            } catch (_: java.io.IOException) {
                // Expected: the first 32 bytes are durable and not selectable.
            }

            val key = sha256(MODEL_ID.toByteArray(Charsets.UTF_8)).take(32)
            assertEquals(32L, File(root, "staging/$key.gguf.part").length())
            assertTrue(store.listModels().isEmpty())
            val record = downloader.download(spec)
            assertEquals(64L, record.sizeBytes)
            assertEquals("bytes=32-", second.requests["Range"])
            assertTrue(store.verifyModel(MODEL_ID))
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun recoversCompletedStagingFileWithoutNetworkRequest() = runBlocking {
        val root = createTempDir(prefix = "mungil-download-recover-")
        try {
            val bytes = validGguf()
            val key = sha256(MODEL_ID.toByteArray(Charsets.UTF_8)).take(32)
            val staging = File(root, "staging").apply { mkdirs() }
            File(staging, "$key.gguf.part").writeBytes(bytes)
            java.util.Properties().apply {
                setProperty("url", SOURCE)
                setProperty("etag", "\"revision-1\"")
                setProperty("total", bytes.size.toString())
            }.let { properties ->
                FileOutputStream(File(staging, "$key.properties")).use {
                    properties.store(it, "test fixture")
                }
            }

            val store = LocalModelStore(File(root, "models"), minimumFreeBytesAfterImport = 0)
            val downloader = LocalModelDownloader(
                store,
                staging,
                minimumFreeBytes = 0,
                connectionFactory = { throw AssertionError("A complete staging file must not access the network.") }
            )

            val record = downloader.download(LocalModelDownloadSpec(MODEL_ID, SOURCE, "Apache-2.0"))
            assertEquals(bytes.size.toLong(), record.sizeBytes)
            assertTrue(store.verifyModel(MODEL_ID))
            assertFalse(File(staging, "$key.gguf.part").exists())
            assertFalse(File(staging, "$key.properties").exists())
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun rejectsDownloadWhenStorageReserveCannotBeSatisfied() = runBlocking {
        val root = createTempDir(prefix = "mungil-download-storage-")
        try {
            val bytes = validGguf()
            val connection = FakeConnection(
                URL(SOURCE),
                HttpURLConnection.HTTP_OK,
                bytes,
                mapOf("Content-Length" to bytes.size.toString(), "ETag" to "\"revision-1\"")
            )
            val staging = File(root, "staging").apply { mkdirs() }
            val store = LocalModelStore(File(root, "models"), minimumFreeBytesAfterImport = 0)
            val downloader = LocalModelDownloader(
                store,
                staging,
                minimumFreeBytes = maxOf(1L, staging.usableSpace),
                connectionFactory = { connection }
            )

            try {
                downloader.download(LocalModelDownloadSpec(MODEL_ID, SOURCE, "Apache-2.0"))
                throw AssertionError("Expected storage reserve rejection")
            } catch (_: java.io.IOException) {
                // Expected: overflow-safe storage arithmetic rejects the request.
            }
            assertTrue(store.listModels().isEmpty())
            assertFalse(File(root, "staging").listFiles().orEmpty().any { it.name.endsWith(".part") })
        } finally {
            root.deleteRecursively()
        }
    }

    private class FakeConnection(
        url: URL,
        private val status: Int,
        private val body: ByteArray,
        private val headers: Map<String, String>,
        private val responseStream: InputStream = ByteArrayInputStream(body)
    ) : HttpURLConnection(url) {
        val requests = mutableMapOf<String, String>()
        var disconnectCount = 0

        override fun connect() = Unit
        override fun disconnect() { disconnectCount++ }
        override fun usingProxy(): Boolean = false
        override fun getResponseCode(): Int = status
        override fun getHeaderField(name: String): String? =
            headers.entries.firstOrNull { it.key.equals(name, ignoreCase = true) }?.value
        override fun getInputStream() = responseStream
        override fun setRequestProperty(key: String, value: String) {
            requests[key] = value
        }
    }

    private class FailingAfterChunkInputStream(
        private val bytes: ByteArray,
        private val chunkSize: Int
    ) : InputStream() {
        private var offset = 0
        private var failed = false

        override fun read(): Int {
            if (offset >= chunkSize && !failed) {
                failed = true
                throw java.io.IOException("simulated socket reset")
            }
            if (offset >= bytes.size) return -1
            return bytes[offset++].toInt() and 0xff
        }

        override fun read(buffer: ByteArray, start: Int, length: Int): Int {
            if (offset >= chunkSize && !failed) {
                failed = true
                throw java.io.IOException("simulated socket reset")
            }
            if (offset >= bytes.size) return -1
            val count = minOf(length, chunkSize - offset, bytes.size - offset)
            bytes.copyInto(buffer, start, offset, offset + count)
            offset += count
            return count
        }
    }

    private class ChunkedInputStream(
        private val bytes: ByteArray,
        private val chunkSize: Int
    ) : InputStream() {
        private var offset = 0

        override fun read(): Int {
            if (offset >= bytes.size) return -1
            return bytes[offset++].toInt() and 0xff
        }

        override fun read(buffer: ByteArray, start: Int, length: Int): Int {
            if (offset >= bytes.size) return -1
            val count = minOf(length, chunkSize, bytes.size - offset)
            bytes.copyInto(buffer, start, offset, offset + count)
            offset += count
            return count
        }
    }

    private fun validGguf(): ByteArray {
        val bytes = ByteArray(64)
        bytes[0] = 'G'.code.toByte()
        bytes[1] = 'G'.code.toByte()
        bytes[2] = 'U'.code.toByte()
        bytes[3] = 'F'.code.toByte()
        ByteBuffer.wrap(bytes, 4, 4).order(ByteOrder.LITTLE_ENDIAN).putInt(3)
        ByteBuffer.wrap(bytes, 8, 8).order(ByteOrder.LITTLE_ENDIAN).putLong(1L)
        ByteBuffer.wrap(bytes, 16, 8).order(ByteOrder.LITTLE_ENDIAN).putLong(1L)
        return bytes
    }

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    companion object {
        private const val MODEL_ID = "ggml-org/Qwen3-0.6B-GGUF"
        private const val SOURCE = "https://huggingface.co/ggml-org/Qwen3-0.6B-GGUF/resolve/main/model.gguf"
    }
}
