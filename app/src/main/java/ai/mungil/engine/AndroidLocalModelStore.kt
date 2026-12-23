package ai.mungil.engine

import android.content.Context
import android.net.Uri
import java.io.File
import java.io.IOException

/** Android Storage Access Framework bridge backed by app-private, no-backup storage. */
class AndroidLocalModelStore(context: Context) {
    private val store = LocalModelStore(File(context.applicationContext.noBackupFilesDir, "models"))

    suspend fun importFromUri(
        uri: Uri,
        modelId: String,
        license: String,
        quantization: String? = null,
        publisherSha256: String? = null,
        runtimeCompatibility: String = "llama.cpp/gguf"
    ): LocalModelRecord {
        val input = contextResolver.openInputStream(uri)
            ?: throw IOException("Unable to open the selected model file.")
        return store.importGguf(
            sourceStream = input,
            modelId = modelId,
            source = "local-import",
            quantization = quantization,
            license = license,
            publisherSha256 = publisherSha256,
            runtimeCompatibility = runtimeCompatibility
        )
    }

    suspend fun listModels(): List<LocalModelRecord> = store.listModels()
    suspend fun findModel(modelId: String): LocalModelRecord? = store.findModel(modelId)
    suspend fun verifyModel(modelId: String): Boolean = store.verifyModel(modelId)
    suspend fun deleteModel(modelId: String): Boolean = store.deleteModel(modelId)

    private val contextResolver = context.applicationContext.contentResolver
}
