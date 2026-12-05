package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

class BoundedAssetStreamingWorkerPoolTest {
    @Test
    fun readsOnWorkerAndReleasesReservationBeforeCallback() {
        val queue = BoundedAssetStreamingQueue(maxPending = 4, maxInFlight = 1, maxReservedBytes = 64, maxSingleAssetBytes = 32)
        val callback = CountDownLatch(1)
        val result = AtomicReference<AssetStreamResult?>()
        val executor = Executors.newSingleThreadExecutor()
        val workers = BoundedAssetStreamingWorkerPool(
            queue,
            AssetStreamReader { key, maxBytes ->
                assertEquals("mesh/a", key)
                assertEquals(16L, maxBytes)
                byteArrayOf(1, 2, 3, 4)
            },
            AssetStreamResultListener { result.set(it); callback.countDown() },
            workerCount = 1,
            executor = executor
        )
        try {
            assertTrue(queue.enqueue(AssetStreamRequest("mesh/a", 1L, 16L, 5, 0)))
            assertEquals(1, workers.pump())
            assertTrue(callback.await(2, TimeUnit.SECONDS))
            assertTrue(result.get()!!.succeeded)
            assertEquals(4, result.get()!!.payload!!.size)
            assertEquals(0L, queue.bytesReserved)
            assertEquals(0, queue.inFlightCount)
        } finally {
            workers.close()
        }
    }

    @Test
    fun oversizedReadFailsAndDoesNotLeakByteReservation() {
        val queue = BoundedAssetStreamingQueue(maxPending = 2, maxInFlight = 1, maxReservedBytes = 64, maxSingleAssetBytes = 32)
        val callback = CountDownLatch(1)
        val result = AtomicReference<AssetStreamResult?>()
        val workers = BoundedAssetStreamingWorkerPool(
            queue,
            AssetStreamReader { _, _ -> ByteArray(9) },
            AssetStreamResultListener { result.set(it); callback.countDown() },
            workerCount = 1
        )
        try {
            assertTrue(queue.enqueue(AssetStreamRequest("texture/a", 1L, 8L, 0, 0)))
            workers.pump()
            assertTrue(callback.await(2, TimeUnit.SECONDS))
            assertFalse(result.get()!!.succeeded)
            assertNotNull(result.get()!!.error)
            assertEquals(0L, queue.bytesReserved)
            assertEquals(0, queue.inFlightCount)
        } finally {
            workers.close()
        }
    }

    @Test
    fun fatalWorkerErrorReleasesReservationWithoutPublishingStalePayload() {
        val queue = BoundedAssetStreamingQueue(maxPending = 2, maxInFlight = 1, maxReservedBytes = 64, maxSingleAssetBytes = 32)
        val started = CountDownLatch(1)
        val callback = CountDownLatch(1)
        val workers = BoundedAssetStreamingWorkerPool(
            queue,
            AssetStreamReader { _, _ ->
                started.countDown()
                throw AssertionError("synthetic fatal worker failure")
            },
            AssetStreamResultListener { callback.countDown() },
            workerCount = 1
        )
        try {
            assertTrue(queue.enqueue(AssetStreamRequest("mesh/fatal", 1L, 8L, 0, 0)))
            assertEquals(1, workers.pump())
            assertTrue(started.await(2, TimeUnit.SECONDS))
            val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(2)
            while (queue.inFlightCount != 0 && System.nanoTime() < deadline) {
                Thread.yield()
            }
            assertEquals(0, queue.inFlightCount)
            assertEquals(0L, queue.bytesReserved)
            assertFalse(callback.await(100, TimeUnit.MILLISECONDS))
        } finally {
            workers.close()
        }
    }

    @Test
    fun cancelledWorkerCannotPublishStaleResult() {
        val queue = BoundedAssetStreamingQueue(maxPending = 2, maxInFlight = 1, maxReservedBytes = 64, maxSingleAssetBytes = 32)
        val started = CountDownLatch(1)
        val callback = CountDownLatch(1)
        val workers = BoundedAssetStreamingWorkerPool(
            queue,
            AssetStreamReader { _, _ ->
                started.countDown()
                try {
                    CountDownLatch(1).await()
                } catch (_: InterruptedException) {
                    Thread.currentThread().interrupt()
                }
                byteArrayOf(1)
            },
            AssetStreamResultListener { callback.countDown() },
            workerCount = 1
        )
        try {
            assertTrue(queue.enqueue(AssetStreamRequest("scene/old", 7L, 8L, 0, 0)))
            workers.pump()
            assertTrue(started.await(2, TimeUnit.SECONDS))
            assertTrue(workers.cancel("scene/old"))
            assertEquals(0L, queue.bytesReserved)
            assertFalse(callback.await(150, TimeUnit.MILLISECONDS))
        } finally {
            workers.close()
        }
    }
}
