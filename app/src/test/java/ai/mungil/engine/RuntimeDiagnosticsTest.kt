package ai.mungil.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class RuntimeDiagnosticsTest {
    @Before
    fun reset() {
        RuntimeDiagnostics.resetForTests()
    }

    @Test
    fun frameTimingsAggregateIntoBoundedHistogramWithoutPerFrameEventGrowth() {
        repeat(100_000) { RuntimeDiagnostics.recordFrame(10_000_000L, 2_000_000L, 3_000_000L) }
        val snapshot = RuntimeDiagnostics.snapshot()
        assertEquals(100_000L, snapshot.frames.count)
        assertEquals(10.0, snapshot.frames.averageWorkMs, 0.0001)
        assertEquals(11.111111, snapshot.frames.p95WorkMs, 0.001)
        assertEquals(0L, snapshot.frames.overThirtyFpsBudget)
        assertTrue(snapshot.events.isEmpty())
    }

    @Test
    fun slowFramesAndCallbackReportDropsAreCountedSeparately() {
        RuntimeDiagnostics.recordFrame(40_000_000L, 5_000_000L, 8_000_000L, droppedReports = 2)
        RuntimeDiagnostics.recordFrame(20_000_000L, 3_000_000L, 4_000_000L)
        val metrics = RuntimeDiagnostics.snapshot().frames
        assertEquals(1L, metrics.overThirtyFpsBudget)
        assertEquals(2L, metrics.droppedMetricReports)
        assertEquals(30.0, metrics.averageWorkMs, 0.0001)
        assertEquals(50.0, metrics.p95WorkMs, 0.001)
    }

    @Test
    fun invalidFrameDurationsAreIgnored() {
        RuntimeDiagnostics.recordFrame(0L)
        RuntimeDiagnostics.recordFrame(-1L)
        assertEquals(0L, RuntimeDiagnostics.snapshot().frames.count)
    }

    @Test
    fun operationMetricsCountFailuresAndPreserveThrownExceptions() {
        RuntimeDiagnostics.recordOperation(RuntimeOperation.SAVE_SLOT, 10_000_000L, true)
        RuntimeDiagnostics.recordOperation(RuntimeOperation.SAVE_SLOT, 30_000_000L, false)
        val summary = RuntimeDiagnostics.snapshot().operations.single()
        assertEquals(RuntimeOperation.SAVE_SLOT, summary.operation)
        assertEquals(2L, summary.count)
        assertEquals(1L, summary.failures)
        assertEquals(20.0, summary.averageMs, 0.0001)

        val failure = IllegalStateException("expected")
        val thrown = assertThrows(IllegalStateException::class.java) {
            RuntimeDiagnostics.measure(RuntimeOperation.LOAD_SLOT) { throw failure }
        }
        assertTrue(thrown === failure)
        assertEquals(1L, RuntimeDiagnostics.snapshot().operations.last().failures)
        val failureEvent = RuntimeDiagnostics.snapshot().events.single { it.code == RuntimeEventCode.OPERATION_FAILED }
        assertEquals("IllegalStateException", failureEvent.detail)
        assertEquals(RuntimeOperation.LOAD_SLOT.ordinal.toLong(), failureEvent.value)
    }

    @Test
    fun eventRingBufferKeepsOnlyNewestBoundedRecords() {
        repeat(200) { RuntimeDiagnostics.recordEvent(RuntimeEventCode.APP_RESUMED, value = it.toLong(), elapsedMs = it.toLong()) }
        val events = RuntimeDiagnostics.snapshot().events
        assertEquals(128, events.size)
        assertEquals(72L, events.first().value)
        assertEquals(199L, events.last().value)
    }

    @Test
    fun deviceSnapshotIsRetainedWithBoundedLabels() {
        RuntimeDiagnostics.updateDeviceSnapshot(
            RuntimeDeviceSnapshot(
                apiLevel = 34,
                manufacturer = "M".repeat(100),
                model = "X".repeat(100),
                deviceTier = "ECO",
                totalRamMb = 4096,
                availableSystemRamMb = 1024,
                appMemoryClassMb = 256,
                lowRamDevice = true,
                cpuCores = 4,
                processCpuPercent = 12.5,
                appPssMb = 120,
                nativePssMb = 24,
                javaPssMb = 48,
                javaHeapUsedMb = 64,
                javaHeapMaxMb = 256,
                internalStorageAvailableMb = 1024,
                thermalStatus = "MODERATE",
                batteryPercent = 75,
                charging = false,
                powerSave = true,
                networkTransport = "WIFI",
                glEsVersion = "3.2"
            )
        )
        val device = RuntimeDiagnostics.snapshot().device
        assertNotNull(device)
        assertEquals(40, device!!.manufacturer.length)
        assertEquals(60, device.model.length)
        assertEquals("ECO", device.deviceTier)
    }

    @Test
    fun jsonExportHasExpectedSchemaAndDoesNotContainUserPayloads() {
        RuntimeDiagnostics.recordEvent(RuntimeEventCode.APP_STARTED, elapsedMs = 10L)
        RuntimeDiagnostics.recordOperation(RuntimeOperation.AI_REQUEST, 5_000_000L, false)
        val json = RuntimeDiagnostics.exportJson()
        val root = Json.parseToJsonElement(json).jsonObject
        assertEquals(1, root["schemaVersion"]!!.jsonPrimitive.int)
        assertEquals("local-only", root["storage"]!!.jsonPrimitive.content)
        assertEquals("APP_STARTED", root["events"]!!.jsonArray.last().jsonObject["code"]!!.jsonPrimitive.content)
        assertFalse(json.contains("authorization"))
        assertTrue(json.endsWith("}"))
    }

    @Test
    fun concurrentFrameCallbacksKeepExactCounts() {
        val workers = List(4) {
            Thread {
                repeat(5_000) { RuntimeDiagnostics.recordFrame(12_000_000L) }
            }.apply { start() }
        }
        workers.forEach { it.join() }
        assertEquals(20_000L, RuntimeDiagnostics.snapshot().frames.count)
    }
}
