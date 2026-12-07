package ai.mungil.engine

/**
 * Bounded, privacy-conscious runtime diagnostics.
 * Frame samples use fixed histograms; only sparse lifecycle/pressure events allocate records.
 * Reports remain on-device unless the user explicitly exports them.
 */
enum class RuntimeEventCode {
    APP_STARTED, APP_RESUMED, APP_PAUSED,
    MEMORY_TRIM_UI_HIDDEN, MEMORY_TRIM_RUNNING_LOW, MEMORY_TRIM_RUNNING_CRITICAL,
    MEMORY_TRIM_BACKGROUND, MEMORY_TRIM_MODERATE, MEMORY_TRIM_COMPLETE,
    LOW_MEMORY, THERMAL_CHANGED, FRAME_METRICS_DROPPED, SAMPLE_FAILURE,
    REPORT_PERSIST_FAILURE, REPORT_EXPORTED, OPERATION_FAILED,
    GAMEPLAY_LEVEL_STARTED, GAMEPLAY_BLUEPRINT_STARTED, GAMEPLAY_LEVEL_CLEARED,
    GAMEPLAY_PAUSED, GAMEPLAY_RESUMED
}

enum class RuntimeOperation {
    LEVEL_START, BLUEPRINT_LAUNCH, SAVE_SLOT, LOAD_SLOT, IMPORT_SAVE,
    ASSET_IMPORT, COMPILER, AI_REQUEST, AUDIO_OPERATION, NETWORK_REQUEST,
    GAMEPLAY_UPDATE_BATCH, WORLD_EVENT_DISPATCH
}

data class RuntimeEvent(val code: RuntimeEventCode, val elapsedMs: Long, val value: Long = 0L, val detail: String? = null)

data class RuntimeDeviceSnapshot(
    val apiLevel: Int,
    val manufacturer: String,
    val model: String,
    val deviceTier: String,
    val totalRamMb: Long,
    val availableSystemRamMb: Long,
    val appMemoryClassMb: Int,
    val lowRamDevice: Boolean,
    val cpuCores: Int,
    val processCpuPercent: Double?,
    val appPssMb: Long,
    val nativePssMb: Long,
    val javaPssMb: Long,
    val javaHeapUsedMb: Long,
    val javaHeapMaxMb: Long,
    val internalStorageAvailableMb: Long,
    val thermalStatus: String,
    val batteryPercent: Int?,
    val charging: Boolean?,
    val powerSave: Boolean,
    val networkTransport: String,
    val glEsVersion: String
)

data class RuntimeFrameMetrics(
    val count: Long,
    val averageWorkMs: Double,
    val p50WorkMs: Double,
    val p95WorkMs: Double,
    val maxWorkMs: Double,
    val overThirtyFpsBudget: Long,
    val droppedMetricReports: Long,
    val averageLayoutMs: Double,
    val averageDrawMs: Double
)

data class RuntimeOperationMetrics(
    val operation: RuntimeOperation,
    val count: Long,
    val failures: Long,
    val averageMs: Double,
    val maxMs: Double
)

data class RuntimeDiagnosticsSnapshot(
    val frames: RuntimeFrameMetrics,
    val operations: List<RuntimeOperationMetrics>,
    val device: RuntimeDeviceSnapshot?,
    val events: List<RuntimeEvent>
)

object RuntimeDiagnostics {
    private const val MAX_EVENTS = 128
    private val bucketUpperNs = longArrayOf(
        8_333_333L, 11_111_111L, 16_666_667L, 22_222_222L,
        33_333_333L, 50_000_000L, 66_666_667L, 100_000_000L, Long.MAX_VALUE
    )
    private val frameBuckets = LongArray(bucketUpperNs.size)
    private val operationCounts = LongArray(RuntimeOperation.entries.size)
    private val operationFailures = LongArray(RuntimeOperation.entries.size)
    private val operationDurationNs = LongArray(RuntimeOperation.entries.size)
    private val operationMaxNs = LongArray(RuntimeOperation.entries.size)
    private val events = arrayOfNulls<RuntimeEvent>(MAX_EVENTS)

    private var eventWriteIndex = 0
    private var eventCount = 0
    private var frameCount = 0L
    private var frameDurationTotalNs = 0L
    private var layoutDurationTotalNs = 0L
    private var drawDurationTotalNs = 0L
    private var maxFrameDurationNs = 0L
    private var overThirtyFpsBudget = 0L
    private var droppedMetricReports = 0L
    private var latestDevice: RuntimeDeviceSnapshot? = null

    @Synchronized
    fun recordFrame(
        totalDurationNs: Long,
        layoutDurationNs: Long = 0L,
        drawDurationNs: Long = 0L,
        droppedReports: Int = 0
    ) {
        if (totalDurationNs <= 0L) return
        frameCount = saturatingAdd(frameCount, 1L)
        frameDurationTotalNs = saturatingAdd(frameDurationTotalNs, totalDurationNs)
        layoutDurationTotalNs = saturatingAdd(layoutDurationTotalNs, layoutDurationNs.coerceAtLeast(0L))
        drawDurationTotalNs = saturatingAdd(drawDurationTotalNs, drawDurationNs.coerceAtLeast(0L))
        if (totalDurationNs > maxFrameDurationNs) maxFrameDurationNs = totalDurationNs
        if (totalDurationNs > 33_333_333L) overThirtyFpsBudget = saturatingAdd(overThirtyFpsBudget, 1L)
        if (droppedReports > 0) droppedMetricReports = saturatingAdd(droppedMetricReports, droppedReports.toLong())

        var bucket = bucketUpperNs.lastIndex
        for (index in bucketUpperNs.indices) {
            if (totalDurationNs <= bucketUpperNs[index]) {
                bucket = index
                break
            }
        }
        frameBuckets[bucket] = saturatingAdd(frameBuckets[bucket], 1L)
    }

    @Synchronized
    fun recordOperation(operation: RuntimeOperation, durationNs: Long, succeeded: Boolean) {
        val index = operation.ordinal
        val duration = durationNs.coerceAtLeast(0L)
        operationCounts[index] = saturatingAdd(operationCounts[index], 1L)
        if (!succeeded) operationFailures[index] = saturatingAdd(operationFailures[index], 1L)
        operationDurationNs[index] = saturatingAdd(operationDurationNs[index], duration)
        if (duration > operationMaxNs[index]) operationMaxNs[index] = duration
    }

    /** Exceptions are counted and rethrown unchanged. Use only around infrequent operations. */
    fun <T> measure(operation: RuntimeOperation, block: () -> T): T =
        measure(operation, { true }, block)

    fun <T> measure(
        operation: RuntimeOperation,
        successPredicate: (T) -> Boolean,
        block: () -> T
    ): T {
        val startedAt = System.nanoTime()
        var succeeded = false
        try {
            val result = block()
            succeeded = successPredicate(result)
            return result
        } catch (error: Exception) {
            recordEvent(
                RuntimeEventCode.OPERATION_FAILED,
                value = operation.ordinal.toLong(),
                detail = error.javaClass.simpleName
            )
            throw error
        } finally {
            recordOperation(operation, System.nanoTime() - startedAt, succeeded)
        }
    }

    @Synchronized
    fun recordEvent(
        code: RuntimeEventCode,
        value: Long = 0L,
        elapsedMs: Long = System.nanoTime() / 1_000_000L,
        detail: String? = null
    ) {
        events[eventWriteIndex] = RuntimeEvent(code, elapsedMs.coerceAtLeast(0L), value, detail?.take(64))
        eventWriteIndex = (eventWriteIndex + 1) % MAX_EVENTS
        if (eventCount < MAX_EVENTS) eventCount += 1
    }

    @Synchronized
    fun updateDeviceSnapshot(snapshot: RuntimeDeviceSnapshot) {
        latestDevice = snapshot.copy(
            manufacturer = snapshot.manufacturer.take(40),
            model = snapshot.model.take(60),
            deviceTier = snapshot.deviceTier.take(16),
            thermalStatus = snapshot.thermalStatus.take(16),
            networkTransport = snapshot.networkTransport.take(16),
            glEsVersion = snapshot.glEsVersion.take(16)
        )
    }

    @Synchronized
    fun snapshot(): RuntimeDiagnosticsSnapshot {
        val count = frameCount
        val frames = RuntimeFrameMetrics(
            count = count,
            averageWorkMs = nanosToMs(if (count == 0L) 0L else frameDurationTotalNs / count),
            p50WorkMs = percentileUpperMs(0.50),
            p95WorkMs = percentileUpperMs(0.95),
            maxWorkMs = nanosToMs(maxFrameDurationNs),
            overThirtyFpsBudget = overThirtyFpsBudget,
            droppedMetricReports = droppedMetricReports,
            averageLayoutMs = nanosToMs(if (count == 0L) 0L else layoutDurationTotalNs / count),
            averageDrawMs = nanosToMs(if (count == 0L) 0L else drawDurationTotalNs / count)
        )
        val operationMetrics = RuntimeOperation.entries.mapIndexedNotNull { index, operation ->
            val operationCount = operationCounts[index]
            if (operationCount == 0L) null else RuntimeOperationMetrics(
                operation, operationCount, operationFailures[index],
                nanosToMs(operationDurationNs[index] / operationCount),
                nanosToMs(operationMaxNs[index])
            )
        }
        val orderedEvents = ArrayList<RuntimeEvent>(eventCount)
        val startIndex = (eventWriteIndex - eventCount + MAX_EVENTS) % MAX_EVENTS
        for (offset in 0 until eventCount) {
            events[(startIndex + offset) % MAX_EVENTS]?.let(orderedEvents::add)
        }
        return RuntimeDiagnosticsSnapshot(frames, operationMetrics, latestDevice, orderedEvents)
    }

    /** User-triggered JSON export. No IDs, prompts, URLs, API keys or user payloads are captured. */
    fun exportJson(): String {
        val data = snapshot()
        return buildString(8_192) {
            append("{\"schemaVersion\":1,\"storage\":\"local-only\",\"frames\":{")
            append("\"count\":").append(data.frames.count).append(',')
            append("\"averageWorkMs\":").append(data.frames.averageWorkMs).append(',')
            append("\"p50WorkMs\":").append(data.frames.p50WorkMs).append(',')
            append("\"p95WorkMs\":").append(data.frames.p95WorkMs).append(',')
            append("\"maxWorkMs\":").append(data.frames.maxWorkMs).append(',')
            append("\"overThirtyFpsBudget\":").append(data.frames.overThirtyFpsBudget).append(',')
            append("\"droppedMetricReports\":").append(data.frames.droppedMetricReports).append(',')
            append("\"averageLayoutMs\":").append(data.frames.averageLayoutMs).append(',')
            append("\"averageDrawMs\":").append(data.frames.averageDrawMs).append("},\"device\":")
            val device = data.device
            if (device == null) {
                append("null")
            } else {
                append('{')
                append("\"apiLevel\":").append(device.apiLevel).append(',')
                append("\"manufacturer\":").append(jsonString(device.manufacturer)).append(',')
                append("\"model\":").append(jsonString(device.model)).append(',')
                append("\"deviceTier\":").append(jsonString(device.deviceTier)).append(',')
                append("\"totalRamMb\":").append(device.totalRamMb).append(',')
                append("\"availableSystemRamMb\":").append(device.availableSystemRamMb).append(',')
                append("\"appMemoryClassMb\":").append(device.appMemoryClassMb).append(',')
                append("\"lowRamDevice\":").append(device.lowRamDevice).append(',')
                append("\"cpuCores\":").append(device.cpuCores).append(',')
                append("\"processCpuPercent\":").append(device.processCpuPercent ?: "null").append(',')
                append("\"appPssMb\":").append(device.appPssMb).append(',')
                append("\"nativePssMb\":").append(device.nativePssMb).append(',')
                append("\"javaPssMb\":").append(device.javaPssMb).append(',')
                append("\"javaHeapUsedMb\":").append(device.javaHeapUsedMb).append(',')
                append("\"javaHeapMaxMb\":").append(device.javaHeapMaxMb).append(',')
                append("\"internalStorageAvailableMb\":").append(device.internalStorageAvailableMb).append(',')
                append("\"thermalStatus\":").append(jsonString(device.thermalStatus)).append(',')
                append("\"batteryPercent\":").append(device.batteryPercent ?: "null").append(',')
                append("\"charging\":").append(device.charging ?: "null").append(',')
                append("\"powerSave\":").append(device.powerSave).append(',')
                append("\"networkTransport\":").append(jsonString(device.networkTransport)).append(',')
                append("\"glEsVersion\":").append(jsonString(device.glEsVersion))
                append('}')
            }
            append(",\"operations\":[")
            data.operations.forEachIndexed { index, item ->
                if (index > 0) append(',')
                append("{\"operation\":").append(jsonString(item.operation.name)).append(',')
                append("\"count\":").append(item.count).append(',')
                append("\"failures\":").append(item.failures).append(',')
                append("\"averageMs\":").append(item.averageMs).append(',')
                append("\"maxMs\":").append(item.maxMs).append('}')
            }
            append("],\"events\":[")
            data.events.forEachIndexed { index, event ->
                if (index > 0) append(',')
                append("{\"code\":").append(jsonString(event.code.name)).append(',')
                append("\"elapsedMs\":").append(event.elapsedMs).append(',')
                append("\"value\":").append(event.value).append(',')
                append("\"detail\":").append(event.detail?.let(::jsonString) ?: "null").append('}')
            }
            append("]}")
        }
    }

    @Synchronized
    internal fun resetForTests() {
        frameBuckets.fill(0L)
        operationCounts.fill(0L)
        operationFailures.fill(0L)
        operationDurationNs.fill(0L)
        operationMaxNs.fill(0L)
        events.fill(null)
        eventWriteIndex = 0
        eventCount = 0
        frameCount = 0L
        frameDurationTotalNs = 0L
        layoutDurationTotalNs = 0L
        drawDurationTotalNs = 0L
        maxFrameDurationNs = 0L
        overThirtyFpsBudget = 0L
        droppedMetricReports = 0L
        latestDevice = null
    }

    private fun percentileUpperMs(percentile: Double): Double {
        if (frameCount == 0L) return 0.0
        val target = kotlin.math.ceil(frameCount * percentile).toLong().coerceAtLeast(1L)
        var cumulative = 0L
        for (index in frameBuckets.indices) {
            cumulative = saturatingAdd(cumulative, frameBuckets[index])
            if (cumulative >= target) {
                return if (bucketUpperNs[index] == Long.MAX_VALUE) 100.0 else nanosToMs(bucketUpperNs[index])
            }
        }
        return 100.0
    }

    private fun nanosToMs(value: Long): Double = value.toDouble() / 1_000_000.0

    private fun saturatingAdd(left: Long, right: Long): Long =
        if (right > 0L && left > Long.MAX_VALUE - right) Long.MAX_VALUE else left + right

    private fun jsonString(value: String): String = buildString(value.length + 2) {
        append('"')
        value.forEach { char ->
            when (char) {
                '"' -> append("\\\"")
                '\\' -> append("\\\\")
                '\b' -> append("\\b")
                '\u000C' -> append("\\f")
                '\n' -> append("\\n")
                '\r' -> append("\\r")
                '\t' -> append("\\t")
                else -> if (char.code < 0x20) {
                    append("\\u")
                    append(char.code.toString(16).padStart(4, '0'))
                } else append(char)
            }
        }
        append('"')
    }
}
