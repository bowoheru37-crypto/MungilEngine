package ai.mungil.engine

import android.app.ActivityManager
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Build
import android.os.Debug
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.os.Process
import android.os.StatFs
import android.os.SystemClock
import android.util.AtomicFile
import android.view.Window
import androidx.annotation.DoNotInline
import androidx.annotation.Keep
import androidx.annotation.RequiresApi
import java.io.Closeable
import java.io.File
import java.io.IOException

/**
 * Android adapter for bounded diagnostics. Sampling and file IO run on a background
 * HandlerThread. Frame callbacks only read primitive timings and update fixed counters.
 * No network upload or user-content collection is performed.
 */
class AndroidRuntimeMonitor(
    context: Context,
    private val window: Window,
    private val onMemoryTrim: ((Int) -> Unit)? = null,
) : Closeable {
    private val appContext = context.applicationContext
    private val diagnosticsThread = HandlerThread(
        "mungil-runtime-diagnostics",
        Process.THREAD_PRIORITY_BACKGROUND
    ).apply { start() }
    private val diagnosticsHandler = Handler(diagnosticsThread.looper)
    private val reportFile = AtomicFile(File(appContext.filesDir, "runtime-diagnostics.json"))

    @Volatile private var started = false
    @Volatile private var closed = false
    private var frameListenerHandle: Any? = null
    private var lastPersistElapsedMs = 0L
    private var previousCpuTimeMs: Long? = null
    private var previousSampleElapsedMs: Long? = null
    private var previousThermalStatus: String? = null
    private var previousLowMemory = false

    private val sampleTask = object : Runnable {
        override fun run() {
            if (!started || closed) return
            sampleDevice()
            val now = SystemClock.elapsedRealtime()
            if (now - lastPersistElapsedMs >= PERSIST_INTERVAL_MS) persistReport()
            if (started && !closed) diagnosticsHandler.postDelayed(this, SAMPLE_INTERVAL_MS)
        }
    }

    fun start() {
        if (closed || started) return
        started = true
        RuntimeDiagnostics.recordEvent(RuntimeEventCode.APP_RESUMED, elapsedMs = SystemClock.elapsedRealtime())
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                frameListenerHandle = Api24FrameMetrics.add(window, diagnosticsHandler) { total, layout, draw, droppedReports ->
                    if (total > 0L) {
                        RuntimeDiagnostics.recordFrame(
                            totalDurationNs = total,
                            layoutDurationNs = layout,
                            drawDurationNs = draw,
                            droppedReports = droppedReports
                        )
                    }
                    if (droppedReports > 0) {
                        RuntimeDiagnostics.recordEvent(
                            RuntimeEventCode.FRAME_METRICS_DROPPED,
                            droppedReports.toLong(),
                            SystemClock.elapsedRealtime()
                        )
                    }
                }
            } catch (_: RuntimeException) {
                RuntimeDiagnostics.recordEvent(RuntimeEventCode.SAMPLE_FAILURE, value = 1L, elapsedMs = SystemClock.elapsedRealtime())
            }
        }
        diagnosticsHandler.removeCallbacks(sampleTask)
        diagnosticsHandler.post(sampleTask)
    }

    fun stop() {
        if (!started) return
        started = false
        val listenerHandle = frameListenerHandle
        if (listenerHandle != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                Api24FrameMetrics.remove(window, listenerHandle)
            } catch (_: RuntimeException) {
                RuntimeDiagnostics.recordEvent(RuntimeEventCode.SAMPLE_FAILURE, value = 2L, elapsedMs = SystemClock.elapsedRealtime())
            }
            frameListenerHandle = null
        }
        diagnosticsHandler.removeCallbacks(sampleTask)
        RuntimeDiagnostics.recordEvent(RuntimeEventCode.APP_PAUSED, elapsedMs = SystemClock.elapsedRealtime())
        diagnosticsHandler.post {
            sampleDevice()
            persistReport()
        }
    }

    fun recordMemoryTrim(level: Int) {
        val code = when (level) {
            ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN -> RuntimeEventCode.MEMORY_TRIM_UI_HIDDEN
            ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW -> RuntimeEventCode.MEMORY_TRIM_RUNNING_LOW
            ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL -> RuntimeEventCode.MEMORY_TRIM_RUNNING_CRITICAL
            ComponentCallbacks2.TRIM_MEMORY_BACKGROUND -> RuntimeEventCode.MEMORY_TRIM_BACKGROUND
            ComponentCallbacks2.TRIM_MEMORY_MODERATE -> RuntimeEventCode.MEMORY_TRIM_MODERATE
            ComponentCallbacks2.TRIM_MEMORY_COMPLETE -> RuntimeEventCode.MEMORY_TRIM_COMPLETE
            else -> return
        }
        RuntimeDiagnostics.recordEvent(code, level.toLong(), SystemClock.elapsedRealtime())
        onMemoryTrim?.invoke(level)
        if (started && !closed) diagnosticsHandler.post { persistReport() }
    }

    fun recordLowMemory() {
        RuntimeDiagnostics.recordEvent(RuntimeEventCode.LOW_MEMORY, elapsedMs = SystemClock.elapsedRealtime())
        onMemoryTrim?.invoke(ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL)
        if (started && !closed) diagnosticsHandler.post { persistReport() }
    }

    override fun close() {
        if (closed) return
        stop()
        closed = true
        diagnosticsHandler.post {
            persistReport()
            diagnosticsThread.quitSafely()
        }
    }

    private fun sampleDevice() {
        try {
            val activityManager = appContext.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            val systemMemory = ActivityManager.MemoryInfo()
            activityManager?.getMemoryInfo(systemMemory)
            val processMemory = Debug.MemoryInfo()
            Debug.getMemoryInfo(processMemory)

            val runtime = Runtime.getRuntime()
            val now = SystemClock.elapsedRealtime()
            val processCpuMs = Process.getElapsedCpuTime()
            val priorCpu = previousCpuTimeMs
            val priorElapsed = previousSampleElapsedMs
            val cpuPercent = if (priorCpu != null && priorElapsed != null && now > priorElapsed) {
                ((processCpuMs - priorCpu).coerceAtLeast(0L).toDouble() /
                    (now - priorElapsed).toDouble() * 100.0)
                    .coerceAtMost(runtime.availableProcessors() * 100.0)
            } else null
            previousCpuTimeMs = processCpuMs
            previousSampleElapsedMs = now

            val powerManager = appContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
            val thermal = thermalStatus(powerManager)
            if (previousThermalStatus != null && previousThermalStatus != thermal) {
                RuntimeDiagnostics.recordEvent(RuntimeEventCode.THERMAL_CHANGED, thermalCode(thermal), now)
            }
            previousThermalStatus = thermal
            if (systemMemory.lowMemory && !previousLowMemory) {
                RuntimeDiagnostics.recordEvent(RuntimeEventCode.LOW_MEMORY, systemMemory.threshold / MB, now)
            }
            previousLowMemory = systemMemory.lowMemory

            val batteryIntent = appContext.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            val batteryLevel = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
            val batteryScale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
            val batteryPercent = if (batteryLevel >= 0 && batteryScale > 0) {
                ((batteryLevel * 100.0) / batteryScale).toInt().coerceIn(0, 100)
            } else null
            val batteryStatus = batteryIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
            val charging = when (batteryStatus) {
                BatteryManager.BATTERY_STATUS_CHARGING, BatteryManager.BATTERY_STATUS_FULL -> true
                BatteryManager.BATTERY_STATUS_DISCHARGING, BatteryManager.BATTERY_STATUS_NOT_CHARGING -> false
                else -> null
            }

            val connectivity = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val transport = networkTransport(connectivity)

            val availableStorageMb = StatFs(appContext.filesDir.absolutePath).availableBytes / MB
            val glVersionRaw = activityManager?.deviceConfigurationInfo?.reqGlEsVersion ?: 0
            val glVersion = if (glVersionRaw > 0) {
                (glVersionRaw shr 16).toString() + "." + (glVersionRaw and 0xffff)
            } else "UNKNOWN"

            RuntimeDiagnostics.updateDeviceSnapshot(
                RuntimeDeviceSnapshot(
                    apiLevel = Build.VERSION.SDK_INT,
                    manufacturer = Build.MANUFACTURER.orEmpty(),
                    model = Build.MODEL.orEmpty(),
                    deviceTier = DeviceProfiler.detectHardwareTier(appContext).name,
                    totalRamMb = systemMemory.totalMem / MB,
                    availableSystemRamMb = systemMemory.availMem / MB,
                    appMemoryClassMb = activityManager?.memoryClass ?: 0,
                    lowRamDevice = activityManager?.isLowRamDevice == true,
                    cpuCores = runtime.availableProcessors(),
                    processCpuPercent = cpuPercent,
                    appPssMb = processMemory.totalPss.toLong() / 1024L,
                    nativePssMb = processMemory.nativePss.toLong() / 1024L,
                    javaPssMb = processMemory.dalvikPss.toLong() / 1024L,
                    javaHeapUsedMb = (runtime.totalMemory() - runtime.freeMemory()) / MB,
                    javaHeapMaxMb = runtime.maxMemory() / MB,
                    internalStorageAvailableMb = availableStorageMb,
                    thermalStatus = thermal,
                    batteryPercent = batteryPercent,
                    charging = charging,
                    powerSave = powerManager?.isPowerSaveMode == true,
                    networkTransport = transport,
                    glEsVersion = glVersion
                )
            )
        } catch (_: Exception) {
            RuntimeDiagnostics.recordEvent(RuntimeEventCode.SAMPLE_FAILURE, elapsedMs = SystemClock.elapsedRealtime())
        }
    }



    /**
     * ConnectivityManager.getActiveNetwork/getNetworkCapabilities require API 23.
     * API 21–22 use the legacy NetworkInfo query, isolated behind a version gate.
     * The deprecated platform API is retained only for the supported API 21–22 path.
     */
    private fun networkTransport(connectivity: ConnectivityManager?): String {
        if (connectivity == null) return "OFFLINE"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return Api23NetworkTransport.read(connectivity)
        }
        return legacyNetworkTransport(connectivity)
    }

    @Suppress("DEPRECATION")
    private fun legacyNetworkTransport(connectivity: ConnectivityManager): String {
        val networkInfo = connectivity.activeNetworkInfo ?: return "OFFLINE"
        if (!networkInfo.isConnected) return "OFFLINE"
        return when (networkInfo.type) {
            ConnectivityManager.TYPE_WIFI -> "WIFI"
            ConnectivityManager.TYPE_MOBILE -> "CELLULAR"
            ConnectivityManager.TYPE_ETHERNET -> "ETHERNET"
            ConnectivityManager.TYPE_BLUETOOTH -> "BLUETOOTH"
            else -> "OTHER"
        }
    }

    private fun thermalStatus(powerManager: PowerManager?): String {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || powerManager == null) return "UNAVAILABLE"
        return when (Api29ThermalMonitor.currentThermalStatus(powerManager)) {
            PowerManager.THERMAL_STATUS_NONE -> "NONE"
            PowerManager.THERMAL_STATUS_LIGHT -> "LIGHT"
            PowerManager.THERMAL_STATUS_MODERATE -> "MODERATE"
            PowerManager.THERMAL_STATUS_SEVERE -> "SEVERE"
            PowerManager.THERMAL_STATUS_CRITICAL -> "CRITICAL"
            PowerManager.THERMAL_STATUS_EMERGENCY -> "EMERGENCY"
            PowerManager.THERMAL_STATUS_SHUTDOWN -> "SHUTDOWN"
            else -> "UNKNOWN"
        }
    }

    private fun thermalCode(value: String): Long = when (value) {
        "LIGHT" -> 1L
        "MODERATE" -> 2L
        "SEVERE" -> 3L
        "CRITICAL" -> 4L
        "EMERGENCY" -> 5L
        "SHUTDOWN" -> 6L
        else -> 0L
    }

    private fun persistReport() {
        var output: java.io.FileOutputStream? = null
        try {
            output = reportFile.startWrite()
            output.write(RuntimeDiagnostics.exportJson().toByteArray(Charsets.UTF_8))
            reportFile.finishWrite(output)
            output = null
            lastPersistElapsedMs = SystemClock.elapsedRealtime()
        } catch (_: IOException) {
            if (output != null) reportFile.failWrite(output)
            RuntimeDiagnostics.recordEvent(RuntimeEventCode.REPORT_PERSIST_FAILURE, elapsedMs = SystemClock.elapsedRealtime())
        }
    }

    private companion object {
        const val MB = 1024L * 1024L
        const val SAMPLE_INTERVAL_MS = 30_000L
        const val PERSIST_INTERVAL_MS = 60_000L
    }
}

/**
 * API 24-only frame metrics adapter. Keep it in a separate, non-inlined class so
 * API 21–23 verification never resolves Window.OnFrameMetricsAvailableListener.
 */
@Keep
@RequiresApi(Build.VERSION_CODES.N)
private object Api24FrameMetrics {
    @DoNotInline
    fun add(
        window: Window,
        handler: Handler,
        onFrame: (Long, Long, Long, Int) -> Unit
    ): Any {
        val listener = Window.OnFrameMetricsAvailableListener { _, metrics, droppedReports ->
            onFrame(
                metrics.getMetric(android.view.FrameMetrics.TOTAL_DURATION),
                metrics.getMetric(android.view.FrameMetrics.LAYOUT_MEASURE_DURATION),
                metrics.getMetric(android.view.FrameMetrics.DRAW_DURATION),
                droppedReports
            )
        }
        window.addOnFrameMetricsAvailableListener(listener, handler)
        return listener
    }

    @DoNotInline
    fun remove(window: Window, listener: Any) {
        window.removeOnFrameMetricsAvailableListener(listener as Window.OnFrameMetricsAvailableListener)
    }
}

@Keep
@RequiresApi(Build.VERSION_CODES.M)
private object Api23NetworkTransport {
    @DoNotInline
    fun read(connectivity: ConnectivityManager): String {
        val network = connectivity.activeNetwork ?: return "OFFLINE"
        val capabilities = connectivity.getNetworkCapabilities(network) ?: return "OFFLINE"
        return when {
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "WIFI"
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "CELLULAR"
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ETHERNET"
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH) -> "BLUETOOTH"
            else -> "OTHER"
        }
    }
}

@Keep
@RequiresApi(Build.VERSION_CODES.Q)
private object Api29ThermalMonitor {
    @DoNotInline
    fun currentThermalStatus(powerManager: PowerManager): Int =
        powerManager.currentThermalStatus
}

