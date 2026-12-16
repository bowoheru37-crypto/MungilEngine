package ai.mungil.engine

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.PowerManager
import androidx.annotation.DoNotInline
import androidx.annotation.Keep
import androidx.annotation.RequiresApi

data class ViewportBounds(
    val left: Float,
    val right: Float,
    val top: Float,
    val bottom: Float
)

object Culling {
    fun isRectInViewport(
        x: Float,
        y: Float,
        w: Float,
        h: Float,
        vp: ViewportBounds,
        margin: Float = 48f
    ): Boolean = isRectInViewport(x, y, w, h, vp.left, vp.right, vp.top, vp.bottom, margin)

    /** Primitive-bounds overload avoids allocating a viewport object inside per-frame render loops. */
    fun isRectInViewport(
        x: Float, y: Float, w: Float, h: Float,
        left: Float, right: Float, top: Float, bottom: Float,
        margin: Float = 48f
    ): Boolean = x + w >= left - margin &&
        x <= right + margin &&
        y + h >= top - margin &&
        y <= bottom + margin

    fun isCircleInViewport(
        cx: Float,
        cy: Float,
        r: Float,
        vp: ViewportBounds,
        margin: Float = 48f
    ): Boolean = isCircleInViewport(cx, cy, r, vp.left, vp.right, vp.top, vp.bottom, margin)

    /** Primitive-bounds overload avoids allocating a viewport object inside per-frame render loops. */
    fun isCircleInViewport(
        cx: Float, cy: Float, r: Float,
        left: Float, right: Float, top: Float, bottom: Float,
        margin: Float = 48f
    ): Boolean = cx + r >= left - margin &&
        cx - r <= right + margin &&
        cy + r >= top - margin &&
        cy - r <= bottom + margin

    fun isPointInViewport(
        x: Float,
        y: Float,
        vp: ViewportBounds,
        margin: Float = 32f
    ): Boolean = x >= vp.left - margin &&
        x <= vp.right + margin &&
        y >= vp.top - margin &&
        y <= vp.bottom + margin
}

object DeviceProfiler {
    /**
     * Bridges Android facts into the platform-neutral policy. GLES 3 and Vulkan
     * are deliberately not assumed here: a renderer adapter must probe the
     * actual context/device before enabling either optional backend.
     */
    fun createPortableRuntimePolicy(context: Context?): PortableRuntimePolicy {
        if (context == null) {
            return PortableRuntimePolicy.negotiate(
                PortableDeviceFacts(0L, 0, 1, true, supportsGles2 = false)
            )
        }
        val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memory = ActivityManager.MemoryInfo()
        manager?.getMemoryInfo(memory)
        return PortableRuntimePolicy.negotiate(
            PortableDeviceFacts(
                totalRamMb = memory.totalMem / (1024L * 1024L),
                appMemoryClassMb = manager?.memoryClass ?: 0,
                cpuCores = Runtime.getRuntime().availableProcessors(),
                lowRam = manager?.isLowRamDevice == true,
                supportsGles2 = true,
                supportsGles3 = false,
                supportsVulkan = false
            )
        )
    }

    fun detectHardwareTier(context: Context? = null): DeviceTierId {
        if (context == null) return DeviceTierId.ECO
        return try {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            val memInfo = ActivityManager.MemoryInfo()
            am?.getMemoryInfo(memInfo)
            val totalMb = memInfo.totalMem / (1024L * 1024L)
            val cores = Runtime.getRuntime().availableProcessors()
            val memoryClassMb = am?.memoryClass ?: 0
            val maxHeapMb = Runtime.getRuntime().maxMemory() / (1024L * 1024L)
            classifyHardwareTier(
                totalRamMb = totalMb,
                memoryClassMb = memoryClassMb,
                maxHeapMb = maxHeapMb,
                cores = cores,
                lowRamDevice = am?.isLowRamDevice == true
            )
        } catch (_: Throwable) {
            DeviceTierId.ECO
        }
    }

    /**
     * Samples Android thermal pressure outside the render hot path. Call from a
     * low-frequency platform monitor and pass the result to Adaptive3DQualityController.
     * Older Android versions safely report NONE because no thermal API is available.
     */
    fun detectThermalPressure(context: Context?): ThermalPressure {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return ThermalPressure.NONE
        }
        val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
            ?: return ThermalPressure.NONE
        return mapThermalStatus(Api29ThermalStatus.currentThermalStatus(power))
    }

    @Keep
    @RequiresApi(Build.VERSION_CODES.Q)
    private object Api29ThermalStatus {
        @DoNotInline
        fun currentThermalStatus(powerManager: PowerManager): Int =
            powerManager.currentThermalStatus
    }

    /** Pure mapping for platform-independent regression tests. */
    fun mapThermalStatus(status: Int): ThermalPressure = when (status) {
        PowerManager.THERMAL_STATUS_LIGHT -> ThermalPressure.LIGHT
        PowerManager.THERMAL_STATUS_MODERATE -> ThermalPressure.MODERATE
        PowerManager.THERMAL_STATUS_SEVERE -> ThermalPressure.SEVERE
        PowerManager.THERMAL_STATUS_CRITICAL,
        PowerManager.THERMAL_STATUS_EMERGENCY,
        PowerManager.THERMAL_STATUS_SHUTDOWN -> ThermalPressure.CRITICAL
        else -> ThermalPressure.NONE
    }

    /** Pure classifier so device-tier decisions can be regression-tested without Android hardware. */
    fun classifyHardwareTier(
        totalRamMb: Long,
        memoryClassMb: Int,
        maxHeapMb: Long,
        cores: Int,
        lowRamDevice: Boolean
    ): DeviceTierId = when {
        lowRamDevice ||
            totalRamMb in 1..3600 ||
            cores in 1..4 ||
            memoryClassMb in 1..256 ||
            maxHeapMb in 1..256 -> DeviceTierId.ECO
        memoryClassMb in 257..512 ||
            maxHeapMb in 257..512 ||
            totalRamMb in 3601..6200 -> DeviceTierId.MID
        else -> DeviceTierId.HD
    }

    fun createDeviceProfile(
        requestedTier: DeviceTierId,
        powerSaveAuto: Boolean,
        context: Context? = null
    ): DeviceProfile {
        val activeTier = if (requestedTier == DeviceTierId.AUTO) {
            detectHardwareTier(context)
        } else {
            requestedTier
        }
        return when (activeTier) {
            DeviceTierId.ECO -> DeviceProfile(
                requestedTier = requestedTier,
                activeTier = DeviceTierId.ECO,
                targetFps = 30,
                dprCap = 1.25f,
                dynamicScale = 0.75f, // 720p -> 540p thermal protection
                shadowBlur = 0,
                particleMax = 45,
                powerSaveAuto = powerSaveAuto,
                renderer = "FD Lite v2 + Qolbu v13 (Itel A70 30Hz)"
            )
            DeviceTierId.MID -> DeviceProfile(
                requestedTier = requestedTier,
                activeTier = DeviceTierId.MID,
                targetFps = if (powerSaveAuto) 45 else 60,
                dprCap = 1.6f,
                dynamicScale = 0.92f,
                shadowBlur = 2,
                particleMax = 96,
                powerSaveAuto = powerSaveAuto,
                renderer = "FD Lite v2 (Mid Tier 45-60Hz)"
            )
            else -> DeviceProfile(
                requestedTier = requestedTier,
                activeTier = DeviceTierId.HD,
                targetFps = 60,
                dprCap = 2.0f,
                dynamicScale = 1.0f,
                shadowBlur = 6,
                particleMax = 160,
                powerSaveAuto = powerSaveAuto,
                renderer = "FD Lite v2 (HD 60Hz)"
            )
        }
    }

    data class DynamicResUpdate(val nextScale: Float, val emaMs: Float)

    fun updateDynamicResolution(
        profile: DeviceProfile,
        frameMs: Float,
        currentScale: Float
    ): DynamicResUpdate {
        val budgetMs = 1000f / profile.targetFps
        val next = when {
            frameMs > budgetMs * 1.18f -> (currentScale - 0.04f).coerceAtLeast(0.60f)
            frameMs < budgetMs * 0.78f -> (currentScale + 0.02f).coerceAtMost(1.0f)
            else -> currentScale
        }
        return DynamicResUpdate(nextScale = next, emaMs = frameMs)
    }
}
