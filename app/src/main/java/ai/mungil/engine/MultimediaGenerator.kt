package ai.mungil.engine

/**
 * MUNGIL Multimedia Generator provider-neutral contracts.
 * Providers are adapters; API keys must be supplied by a secure backend or user configuration,
 * never embedded in the Android APK or committed to source control.
 */
enum class MediaKind { IMAGE, VIDEO, AUDIO }
enum class GenerationMode { TEXT_TO_MEDIA, IMAGE_TO_IMAGE, IMAGE_TO_VIDEO, TEXT_TO_AUDIO, TEXT_TO_SPEECH, VIDEO_EDIT }

data class MediaGenerationRequest(
    val kind: MediaKind,
    val mode: GenerationMode,
    val prompt: String,
    val negativePrompt: String = "",
    val referenceUris: List<String> = emptyList(),
    val aspectRatio: String = "auto",
    val durationSeconds: Int? = null,
    val seed: Long? = null,
    val providerId: String? = null,
    val modelId: String? = null,
    val generationContext: GenerationContext? = null,
    val variationSalt: Long? = null,
    val width: Int? = null,
    val height: Int? = null,
    val steps: Int? = null,
    val cfgScale: Float? = null,
    val guidanceScale: Float? = null,
    val sampler: String? = null,
    val scheduler: String? = null,
    val denoise: Float? = null,
    val stylePreset: String? = null
)

sealed interface GenerationState {
    data object Idle : GenerationState
    data class Queued(val jobId: String) : GenerationState
    data class Running(val jobId: String, val progress: Int? = null) : GenerationState
    data class Completed(val jobId: String, val outputUri: String, val mimeType: String, val diagnostics: String? = null) : GenerationState
    data class Failed(val jobId: String?, val message: String, val retryable: Boolean) : GenerationState
}

data class GeneratorProvider(
    val id: String,
    val displayName: String,
    val supportedKinds: Set<MediaKind>,
    val supportedModes: Set<GenerationMode>,
    val requiresRemoteBackend: Boolean = true,
    val enabled: Boolean = false
)

interface MultimediaGeneratorProvider {
    val descriptor: GeneratorProvider
    suspend fun submit(request: MediaGenerationRequest): GenerationState
    suspend fun poll(jobId: String): GenerationState
    suspend fun cancel(jobId: String): Boolean
}

/** Provider registry with explicit opt-in/availability, not a fake fallback. */
class MultimediaGeneratorRegistry(providers: List<MultimediaGeneratorProvider>) {
    private val providers = providers.associateBy { it.descriptor.id }

    fun available(kind: MediaKind): List<GeneratorProvider> =
        providers.values.map { it.descriptor }.filter { it.enabled && kind in it.supportedKinds }

    fun provider(id: String): MultimediaGeneratorProvider? =
        providers[id]?.takeIf { it.descriptor.enabled }
}
