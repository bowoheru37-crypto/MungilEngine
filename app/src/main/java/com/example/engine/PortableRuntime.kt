package com.example.engine

import kotlin.math.max
import kotlin.math.min

/**
 * Allocation-bounded, platform-neutral runtime primitives.
 * Android/UI/GPU APIs must remain in adapters; this file is safe for JVM tests
 * and can be reused by desktop or retro-oriented ports.
 */
enum class PortableBackend { SOFTWARE_INDEXED, OPENGL_ES_2, OPENGL_ES_3, VULKAN, RETRO_ADAPTER }

data class PortableDeviceFacts(
    val totalRamMb: Long,
    val appMemoryClassMb: Int,
    val cpuCores: Int,
    val lowRam: Boolean,
    val supportsGles2: Boolean = true,
    val supportsGles3: Boolean = false,
    val supportsVulkan: Boolean = false
)

data class PortableRuntimePolicy(
    val tier: DeviceTierId,
    val backend: PortableBackend,
    val logicalWidth: Int,
    val logicalHeight: Int,
    val targetFps: Int,
    val maxEntities: Int,
    val maxParticles: Int,
    val memoryBudgetBytes: Long,
    val maxFrameDeltaNanos: Long = 250_000_000L,
    val maxCatchUpSteps: Int = 5
) {
    init {
        require(logicalWidth in 1..640 && logicalHeight in 1..480)
        require(targetFps in 15..120)
        require(maxEntities in 1..4096 && maxParticles in 0..512)
        require(memoryBudgetBytes in 1L..256L * 1024L * 1024L)
        require(maxFrameDeltaNanos in 1L..1_000_000_000L)
        require(maxCatchUpSteps in 1..16)
    }

    companion object {
        fun negotiate(facts: PortableDeviceFacts): PortableRuntimePolicy {
            val ram = facts.totalRamMb.coerceAtLeast(0L)
            val heap = facts.appMemoryClassMb.coerceAtLeast(0)
            val cores = facts.cpuCores.coerceAtLeast(1)
            val tier = when {
                facts.lowRam || ram in 1..3600 || heap in 1..256 || cores <= 4 -> DeviceTierId.ECO
                ram in 3601..6200 || heap in 257..512 -> DeviceTierId.MID
                else -> DeviceTierId.HD
            }
            val backend = when {
                facts.supportsVulkan && tier == DeviceTierId.HD -> PortableBackend.VULKAN
                facts.supportsGles3 && tier != DeviceTierId.ECO -> PortableBackend.OPENGL_ES_3
                facts.supportsGles2 -> PortableBackend.OPENGL_ES_2
                else -> PortableBackend.SOFTWARE_INDEXED
            }
            val budgetMb = when (tier) {
                DeviceTierId.ECO -> min(48, max(8, heap / 4))
                DeviceTierId.MID -> min(96, max(16, heap / 3))
                else -> min(192, max(24, heap / 3))
            }
            return when (tier) {
                DeviceTierId.ECO -> PortableRuntimePolicy(tier, backend, 256, 224, 30, 128, 32, budgetMb * 1024L * 1024L)
                DeviceTierId.MID -> PortableRuntimePolicy(tier, backend, 320, 240, 45, 512, 96, budgetMb * 1024L * 1024L)
                else -> PortableRuntimePolicy(tier, backend, 640, 360, 60, 2048, 160, budgetMb * 1024L * 1024L)
            }
        }
    }
}

/** Fixed-step clock with bounded catch-up to prevent a spiral of death after stalls. */
class FixedStepClock(
    val stepNanos: Long = 16_666_667L,
    private val maxDeltaNanos: Long = 250_000_000L,
    private val maxSteps: Int = 5
) {
    init {
        require(stepNanos > 0L)
        require(maxDeltaNanos >= stepNanos)
        require(maxSteps in 1..16)
    }

    private var previousNanos = Long.MIN_VALUE
    private var accumulator = 0L
    var droppedNanos: Long = 0L
        private set

    fun reset(nowNanos: Long) {
        previousNanos = nowNanos
        accumulator = 0L
    }

    /** Returns the number of simulation ticks to execute this frame. */
    fun advance(nowNanos: Long): Int {
        if (previousNanos == Long.MIN_VALUE) {
            reset(nowNanos)
            return 0
        }
        // nanoTime is an arbitrary monotonic origin; subtraction is the wrap-safe elapsed-time operation.
        val elapsed = nowNanos - previousNanos
        val rawDelta = elapsed.coerceAtLeast(0L)
        previousNanos = nowNanos
        val delta = rawDelta.coerceAtMost(maxDeltaNanos)
        if (rawDelta > delta) droppedNanos = saturatingAdd(droppedNanos, rawDelta - delta)
        accumulator = saturatingAdd(accumulator, delta)
        val available = (accumulator / stepNanos).coerceAtMost(maxSteps.toLong()).toInt()
        accumulator -= available * stepNanos
        if (accumulator >= stepNanos) {
            val discarded = accumulator - (accumulator % stepNanos)
            droppedNanos = saturatingAdd(droppedNanos, discarded)
            accumulator %= stepNanos
        }
        return available
    }

    private fun saturatingAdd(a: Long, b: Long): Long =
        if (b > 0L && a > Long.MAX_VALUE - b) Long.MAX_VALUE else a + b
}

/** Small indexed-color framebuffer suitable for a 256x224 software/retro path. */
class IndexedFrameBuffer(width: Int = 256, height: Int = 224, maxPixels: Int = 512 * 480) {
    val width: Int
    val height: Int
    private val pixels: ByteArray

    init {
        require(width in 1..512 && height in 1..480)
        val count = width.toLong() * height.toLong()
        require(count <= maxPixels.toLong() && count <= Int.MAX_VALUE.toLong())
        this.width = width
        this.height = height
        pixels = ByteArray(count.toInt())
    }

    fun clear(index: Int = 0) {
        pixels.fill(index.coerceIn(0, 255).toByte())
    }

    fun setPixel(x: Int, y: Int, index: Int): Boolean {
        if (x !in 0 until width || y !in 0 until height) return false
        pixels[y * width + x] = index.coerceIn(0, 255).toByte()
        return true
    }

    /** Clips before iterating, so extreme or negative rectangles cannot cause unbounded work. */
    fun fillRect(x: Int, y: Int, rectWidth: Int, rectHeight: Int, index: Int) {
        if (rectWidth <= 0 || rectHeight <= 0) return
        val left = x.coerceIn(0, width)
        val top = y.coerceIn(0, height)
        val right = (x.toLong() + rectWidth.toLong()).coerceIn(0L, width.toLong()).toInt()
        val bottom = (y.toLong() + rectHeight.toLong()).coerceIn(0L, height.toLong()).toInt()
        if (right <= left || bottom <= top) return
        val value = index.coerceIn(0, 255).toByte()
        for (row in top until bottom) pixels.fill(value, row * width + left, row * width + right)
    }

    /** Copies only after caller provides an exactly-sized destination buffer. */
    fun copyTo(destination: ByteArray): Boolean {
        if (destination.size != pixels.size) return false
        pixels.copyInto(destination)
        return true
    }

    fun pixelCount(): Int = pixels.size
}

/** Stateful EMA + hysteresis scaler; rejects NaN/Infinity and bounds all output. */
class AdaptiveResolutionController(
    initialScale: Float = 1f,
    private val minimumScale: Float = 0.60f,
    private val maximumScale: Float = 1f,
    private val smoothing: Float = 0.20f
) {
    var scale: Float = initialScale.coerceIn(minimumScale, maximumScale)
        private set
    var smoothedFrameMs: Float = 0f
        private set
    private var initialized = false
    private var cooldown = 0

    init {
        require(minimumScale > 0f && minimumScale <= maximumScale && maximumScale <= 1f)
        require(smoothing in 0.01f..1f)
    }

    fun sample(frameMs: Float, targetFps: Int): Float {
        if (!frameMs.isFinite() || frameMs <= 0f || targetFps !in 15..240) return scale
        smoothedFrameMs = if (initialized) {
            smoothedFrameMs + smoothing * (frameMs - smoothedFrameMs)
        } else {
            initialized = true
            frameMs
        }
        if (cooldown > 0) {
            cooldown--
            return scale
        }
        val budget = 1000f / targetFps
        when {
            smoothedFrameMs > budget * 1.12f -> {
                scale = (scale - 0.04f).coerceAtLeast(minimumScale)
                cooldown = 2
            }
            smoothedFrameMs < budget * 0.72f -> {
                scale = (scale + 0.02f).coerceAtMost(maximumScale)
                cooldown = 4
            }
        }
        return scale
    }
}
