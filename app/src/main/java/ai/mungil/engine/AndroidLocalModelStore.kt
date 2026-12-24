package ai.mungil.engine

import android.content.Context
import android.net.Uri
import java.io.File
import java.io.IOException

/** Android Storage Access Framework bridge backed by app-private, no-backup storage. */
class AndroidLocalModelStore(context: Context) {
    private val appContext = context.applicationContext
    private val store = LocalModelStore(File(appContext.noBackupFilesDir, "models"))
    private val downloader = LocalModelDownloader(
        store = store,
        stagingDirectory = File(appContext.noBackupFilesDir, "model-downloads")
    )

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

    suspend fun downloadFromHttps(
        spec: LocalModelDownloadSpec,
        onProgress: (LocalModelDownloadProgress) -> Unit = {}
    ): LocalModelRecord = downloader.download(spec, onProgress)

    suspend fun listModels(): List<LocalModelRecord> = store.listModels()
    suspend fun findModel(modelId: String): LocalModelRecord? = store.findModel(modelId)
    suspend fun verifyModel(modelId: String): Boolean = store.verifyModel(modelId)
    suspend fun verifiedModelFile(modelId: String): File? = store.verifiedModelFile(modelId)

    fun createInProcessBackend(
        modelId: String,
        contextTokens: Int = 1_024,
        threads: Int = 2
    ): LlamaCppJniBackend = LlamaCppJniBackend(this, modelId, contextTokens, threads)

    fun createInProcessCoordinator(
        modelId: String,
        contextTokens: Int = 1_024,
        threads: Int = 2
    ): LocalLlmCoordinator = LocalLlmCoordinator(
        createInProcessBackend(modelId, contextTokens, threads),
        modelId
    )
    suspend fun deleteModel(modelId: String): Boolean = store.deleteModel(modelId)

    private val contextResolver = context.applicationContext.contentResolver
}
