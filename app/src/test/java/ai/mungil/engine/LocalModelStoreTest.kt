package ai.mungil.engine

import java.io.ByteArrayInputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LocalModelStoreTest {
    @Test
    fun importsListsVerifiesAndDeletesGgufModel() = runBlocking {
        val root = createTempDir(prefix = "mungil-model-store-")
        try {
            val bytes = validGguf()
            val store = LocalModelStore(root, minimumFreeBytesAfterImport = 0)
            val record = store.importGguf(
                ByteArrayInputStream(bytes),
                modelId = "ggml-org/Qwen3-0.6B-GGUF",
                source = "https://huggingface.co/ggml-org/Qwen3-0.6B-GGUF",
                revision = "main",
                quantization = "Q4_0",
                license = "Apache-2.0",
                publisherSha256 = sha256(bytes)
            )
            assertEquals("GGUF", record.format)
            assertEquals(bytes.size.toLong(), record.sizeBytes)
            assertEquals(record.sha256, record.publisherSha256)
            assertEquals(record, store.listModels().single())
            assertTrue(store.verifyModel(record.id))
            assertEquals(File(root, record.fileName).canonicalFile, store.verifiedModelFile(record.id)?.canonicalFile)
            assertTrue(store.deleteModel(record.id))
            assertFalse(store.verifyModel(record.id))
            assertNull(store.findModel(record.id))
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun rejectsNonGgufAndUnsupportedVersionsWithoutLeavingPartialFiles() = runBlocking {
        val root = createTempDir(prefix = "mungil-model-store-")
        try {
            val store = LocalModelStore(root, minimumFreeBytesAfterImport = 0)
            assertThrowsIOException {
                runBlocking {
                    store.importGguf(
                        ByteArrayInputStream(ByteArray(64)),
                        "org/model",
                        "https://huggingface.co/org/model",
                        license = "Apache-2.0"
                    )
                }
            }
            val unsupported = validGguf(version = 4)
            assertThrowsIOException {
                runBlocking {
                    store.importGguf(
                        ByteArrayInputStream(unsupported),
                        "org/model",
                        "https://huggingface.co/org/model",
                        license = "Apache-2.0"
                    )
                }
            }
            assertTrue(store.listModels().isEmpty())
            assertFalse(root.listFiles().orEmpty().any { it.name.endsWith(".part") })
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun rejectsPublisherChecksumMismatchAndDuplicateModelIds() = runBlocking {
        val root = createTempDir(prefix = "mungil-model-store-")
        try {
            val store = LocalModelStore(root, minimumFreeBytesAfterImport = 0)
            val bytes = validGguf()
            assertThrowsIOException {
                runBlocking {
                    store.importGguf(
                        ByteArrayInputStream(bytes),
                        "org/model",
                        "https://huggingface.co/org/model",
                        license = "Apache-2.0",
                        publisherSha256 = "0".repeat(64)
                    )
                }
            }
            val imported = store.importGguf(
                ByteArrayInputStream(bytes),
                "org/model",
                "https://huggingface.co/org/model",
                license = "Apache-2.0"
            )
            assertNotNull(imported)
            assertThrowsIllegalArgument {
                runBlocking {
                    store.importGguf(
                        ByteArrayInputStream(bytes),
                        "org/model",
                        "https://huggingface.co/org/model",
                        license = "Apache-2.0"
                    )
                }
            }
            assertEquals(1, store.listModels().size)
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun rejectsUnsafeModelIdsAndNonHttpsSources() = runBlocking {
        val root = createTempDir(prefix = "mungil-model-store-")
        try {
            val store = LocalModelStore(root, minimumFreeBytesAfterImport = 0)
            assertThrowsIllegalArgument {
                runBlocking {
                    store.importGguf(
                        ByteArrayInputStream(validGguf()),
                        "../escape",
                        "https://huggingface.co/org/model",
                        license = "Apache-2.0"
                    )
                }
            }
            assertThrowsIllegalArgument {
                runBlocking {
                    store.importGguf(
                        ByteArrayInputStream(validGguf()),
                        "org/model",
                        "http://huggingface.co/org/model",
                        license = "Apache-2.0"
                    )
                }
            }
            assertTrue(store.listModels().isEmpty())
        } finally {
            root.deleteRecursively()
        }
    }


    @Test
    fun acceptsLocalSafImportMarkerAndDetectsPostImportCorruption() = runBlocking {
        val root = createTempDir(prefix = "mungil-model-store-")
        try {
            val store = LocalModelStore(root, minimumFreeBytesAfterImport = 0)
            val bytes = validGguf()
            val record = store.importGguf(
                ByteArrayInputStream(bytes),
                "local/imported-model",
                "local-import",
                license = "User-provided"
            )
            assertTrue(store.verifyModel(record.id))
            val corrupted = bytes.copyOf().also { it[30] = (it[30].toInt() xor 0x01).toByte() }
            File(root, record.fileName).writeBytes(corrupted)
            assertFalse(store.verifyModel(record.id))
            assertNull(store.verifiedModelFile(record.id))
        } finally {
            root.deleteRecursively()
        }
    }


    @Test
    fun recoversManifestBackupAfterInterruptedReplacement() = runBlocking {
        val root = createTempDir(prefix = "mungil-model-store-")
        try {
            File(root, ".models.json.bak").writeText("""{"schemaVersion":1,"models":[]}""")
            val store = LocalModelStore(root, minimumFreeBytesAfterImport = 0)
            assertTrue(store.listModels().isEmpty())
            assertTrue(File(root, LocalModelStore.MANIFEST_FILE).isFile)
            assertFalse(File(root, ".models.json.bak").exists())
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun rejectsFilesAboveConfiguredSizeLimit() = runBlocking {
        val root = createTempDir(prefix = "mungil-model-store-")
        try {
            val store = LocalModelStore(root, maxModelBytes = 32, minimumFreeBytesAfterImport = 0)
            assertThrowsIOException {
                runBlocking {
                    store.importGguf(
                        ByteArrayInputStream(validGguf()),
                        "org/model",
                        "https://huggingface.co/org/model",
                        license = "Apache-2.0"
                    )
                }
            }
            assertTrue(store.listModels().isEmpty())
        } finally {
            root.deleteRecursively()
        }
    }

    private fun validGguf(version: Int = 3): ByteArray {
        val bytes = ByteArray(64)
        bytes[0] = 'G'.code.toByte()
        bytes[1] = 'G'.code.toByte()
        bytes[2] = 'U'.code.toByte()
        bytes[3] = 'F'.code.toByte()
        ByteBuffer.wrap(bytes, 4, 4).order(ByteOrder.LITTLE_ENDIAN).putInt(version)
        ByteBuffer.wrap(bytes, 8, 8).order(ByteOrder.LITTLE_ENDIAN).putLong(1L)
        ByteBuffer.wrap(bytes, 16, 8).order(ByteOrder.LITTLE_ENDIAN).putLong(1L)
        return bytes
    }

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    private fun assertThrowsIllegalArgument(block: () -> Unit) {
        try {
            block()
            throw AssertionError("Expected IllegalArgumentException")
        } catch (_: IllegalArgumentException) {
            // Expected.
        }
    }

    private fun assertThrowsIOException(block: () -> Unit) {
        try {
            block()
            throw AssertionError("Expected IOException")
        } catch (_: java.io.IOException) {
            // Expected.
        }
    }
}


    @Test
    fun rejectsModelSymlinkThatEscapesPrivateStorage() = runBlocking {
        val root = createTempDir(prefix = "mungil-model-store-")
        val outside = File(root.parentFile, root.name + "-outside.gguf")
        try {
            val store = LocalModelStore(root, minimumFreeBytesAfterImport = 0)
            val record = store.importGguf(
                ByteArrayInputStream(validGguf()),
                "org/model",
                "https://huggingface.co/org/model",
                license = "Apache-2.0"
            )
            val modelFile = File(root, record.fileName)
            assertTrue(modelFile.delete())
            outside.writeBytes(validGguf())
            java.nio.file.Files.createSymbolicLink(modelFile.toPath(), outside.toPath())
            assertThrowsIOException { runBlocking { store.verifiedModelFile(record.id) } }
        } finally {
            root.deleteRecursively()
            outside.delete()
        }
    }
