package com.example.engine

import android.content.ComponentCallbacks2
import android.content.Context
import android.app.ActivityManager
import android.content.res.Configuration
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import java.util.concurrent.Executors
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

enum class NativeRuntimeState { UNAVAILABLE, MODEL_READY, LOADING, GENERATING, DEGRADED, RELEASED }

/**
 * Owns the native model lifecycle. Inference is serialized and never runs on
 * the UI/game thread. The model is released under Android memory pressure.
 */
class LocalLlmRuntimeManager(context: Context) : LocalLlmBackend, ComponentCallbacks2, DefaultLifecycleObserver, AutoCloseable {
    private val appContext = context.applicationContext
    private val modelManager = LocalModelManager(appContext)
    private val native = runCatching { NativeLlamaBridge() }.getOrNull()
    private val mutex = Mutex()
    private val maintenanceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val inferenceExecutor = Executors.newSingleThreadExecutor { task -> Thread(task, "MungilLocalLLM").apply { isDaemon = true } }
    @Volatile private var loadedModelId: String? = null
    @Volatile var runtimeState: NativeRuntimeState = if (native == null) NativeRuntimeState.UNAVAILABLE else NativeRuntimeState.RELEASED
        private set
    override val id: String = "llama.cpp-native-arm64"

    init {
        appContext.registerComponentCallbacks(this)
        ProcessLifecycleOwner.get().lifecycle.addObserver(this)
    }

    suspend fun loadModel(
        artifact: LocalModelArtifact,
        contextTokens: Int = 1_024,
        threads: Int = recommendedThreads()
    ): Boolean = mutex.withLock {
        require(contextTokens in 256..4_096 && threads in 1..4)
        val bridge = native ?: run { runtimeState = NativeRuntimeState.UNAVAILABLE; return@withLock false }
        runtimeState = NativeRuntimeState.LOADING
        try {
            val activityManager = appContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val memoryInfo = ActivityManager.MemoryInfo()
            activityManager.getMemoryInfo(memoryInfo)
            if (memoryInfo.lowMemory || memoryInfo.availMem < MIN_FREE_RAM_BEFORE_LOAD ||
                (activityManager.isLowRamDevice && artifact.expectedBytes > MAX_LOW_RAM_MODEL_BYTES)) {
                runtimeState = NativeRuntimeState.DEGRADED
                return@withLock false
            }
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
            val prompt = request.systemInstruction + "\n\nUser: " + request.prompt + "\nAssistant:"
            val output = suspendCancellableCoroutine<String> { continuation ->
                continuation.invokeOnCancellation { bridge.nativeCancel() }
                NativeInferenceTask.enqueue(
                    executor = inferenceExecutor,
                    isActive = { continuation.isActive },
                    resetCancel = { bridge.nativeResetCancel() },
                    generate = {
                        bridge.nativeGenerate(prompt, request.maxOutputTokens)
                            ?: throw IllegalStateException("Native inference failed or context budget was exceeded.")
                    },
                    onSuccess = { continuation.resume(it) },
                    onFailure = { continuation.resumeWithException(it) }
                )
            }
            runtimeState = NativeRuntimeState.MODEL_READY
            output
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
            native?.nativeCancel()
            maintenanceScope.launch { runCatching { release() } }
        }
    }

    override fun onStop(owner: LifecycleOwner) {
        native?.nativeCancel()
        maintenanceScope.launch { runCatching { release() } }
    }

    override fun onConfigurationChanged(newConfig: Configuration) = Unit
    override fun onLowMemory() { onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_COMPLETE) }

    override fun close() {
        appContext.unregisterComponentCallbacks(this)
        ProcessLifecycleOwner.get().lifecycle.removeObserver(this)
        native?.nativeCancel()
        maintenanceScope.launch {
            runCatching { release() }
            inferenceExecutor.shutdown()
            maintenanceScope.cancel()
        }
    }

    private fun recommendedThreads(): Int {
        val cores = Runtime.getRuntime().availableProcessors().coerceAtLeast(1)
        return cores.coerceAtMost(2)
    }

    companion object {
        private const val MIN_FREE_RAM_BEFORE_LOAD = 384L * 1024L * 1024L
        private const val MAX_LOW_RAM_MODEL_BYTES = 512L * 1024L * 1024L
    }
}

/**
 * Runs one native generation on the serial worker. Cancellation reset must happen
 * inside the worker immediately before generation, never when the task is queued:
 * otherwise a later request can clear the cancel flag of an earlier in-flight call.
 */
internal object NativeInferenceTask {
    fun enqueue(
        executor: java.util.concurrent.Executor,
        isActive: () -> Boolean,
        resetCancel: () -> Unit,
        generate: () -> String,
        onSuccess: (String) -> Unit,
        onFailure: (Exception) -> Unit
    ) {
        executor.execute {
            if (!isActive()) return@execute
            resetCancel()
            try {
                val result = generate()
                if (isActive()) onSuccess(result)
            } catch (error: Exception) {
                if (isActive()) onFailure(error)
            }
        }
    }
}
