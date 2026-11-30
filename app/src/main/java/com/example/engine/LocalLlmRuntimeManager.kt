package com.example.engine

import android.content.ComponentCallbacks2
import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.Debug
import android.os.Process
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

enum class NativeRuntimeState { UNAVAILABLE, MODEL_READY, LOADING, GENERATING, DEGRADED, RELEASED }

/**
 * Owns the native model lifecycle. Inference is serialized and never runs on
 * the UI/game thread. The model is released under Android memory pressure.
 */
class LocalLlmRuntimeManager(context: Context) : LocalLlmBackend, ComponentCallbacks2, AutoCloseable {
    private val appContext = context.applicationContext
    private val modelManager = LocalModelManager(appContext)
    private val native = runCatching { NativeLlamaBridge() }.getOrNull()
    private val mutex = Mutex()
    @Volatile private var loadedModelId: String? = null
    @Volatile var runtimeState: NativeRuntimeState = if (native == null) NativeRuntimeState.UNAVAILABLE else NativeRuntimeState.RELEASED
        private set
    override val id: String = "llama.cpp-native-arm64"

    init { appContext.registerComponentCallbacks(this) }

    suspend fun loadModel(
        artifact: LocalModelArtifact,
        contextTokens: Int = 1_024,
        threads: Int = recommendedThreads()
    ): Boolean = mutex.withLock {
        require(contextTokens in 256..4_096 && threads in 1..4)
        val bridge = native ?: run { runtimeState = NativeRuntimeState.UNAVAILABLE; return@withLock false }
        runtimeState = NativeRuntimeState.LOADING
        try {
            val file = modelManager.ensureModel(artifact)
            withContext(Dispatchers.IO) {
                val loaded = bridge.nativeLoad(file.absolutePath, contextTokens, threads)
                if (loaded) loadedModelId = artifact.id
                loaded
            }.also { runtimeState = if (it) NativeRuntimeState.MODEL_READY else NativeRuntimeState.DEGRADED }
        } catch (cancelled: CancellationException) {
            runtimeState = NativeRuntimeState.RELEASED
            throw cancelled
        } catch (_: Exception) {
            runtimeState = NativeRuntimeState.DEGRADED
            false
        }
    }

    override suspend fun probe(): Boolean =
        native != null && runtimeState == NativeRuntimeState.MODEL_READY && loadedModelId != null

    override suspend fun generate(request: LocalLlmRequest): String = mutex.withLock {
        val bridge = native ?: error("Native llama.cpp library is unavailable for this ABI.")
        check(runtimeState == NativeRuntimeState.MODEL_READY) { "Load a verified local model first." }
        runtimeState = NativeRuntimeState.GENERATING
        try {
            withContext(Dispatchers.Default) {
                bridge.nativeGenerate(
                    request.systemInstruction + "\n\nUser: " + request.prompt + "\nAssistant:",
                    request.maxOutputTokens
                ) ?: throw IllegalStateException("Native inference failed or context budget was exceeded.")
            }.also { runtimeState = NativeRuntimeState.MODEL_READY }
        } catch (cancelled: CancellationException) {
            runtimeState = NativeRuntimeState.MODEL_READY
            throw cancelled
        } catch (error: Exception) {
            runtimeState = NativeRuntimeState.DEGRADED
            throw error
        }
    }

    suspend fun release() = mutex.withLock {
        native?.nativeUnload()
        loadedModelId = null
        runtimeState = NativeRuntimeState.RELEASED
    }

    override fun onTrimMemory(level: Int) {
        if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) {
            // Native unload is synchronized on the native side; avoid blocking the main thread.
            kotlinx.coroutines.GlobalScope.launch(Dispatchers.IO) { runCatching { release() } }
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) = Unit
    override fun onLowMemory() { onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_COMPLETE) }

    override fun close() {
        appContext.unregisterComponentCallbacks(this)
        native?.nativeUnload()
        loadedModelId = null
        runtimeState = NativeRuntimeState.RELEASED
    }

    private fun recommendedThreads(): Int {
        val cores = Runtime.getRuntime().availableProcessors().coerceAtLeast(1)
        return cores.coerceAtMost(2)
    }
}
