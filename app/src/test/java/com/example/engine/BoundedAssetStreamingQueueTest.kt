package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BoundedAssetStreamingQueueTest {
    private fun request(
        key: String,
        bytes: Long = 100L,
        priority: Int = 0,
        epoch: Long = 1L
    ) = AssetStreamRequest(key, epoch, bytes, priority, 0)

    @Test
    fun enforcesPendingCapacityAndCombinedByteBudget() {
        val queue = BoundedAssetStreamingQueue(
            maxPending = 2, maxInFlight = 1,
            maxReservedBytes = 200, maxSingleAssetBytes = 150
        )
        assertTrue(queue.enqueue(request("a", 100)))
        assertTrue(queue.enqueue(request("b", 100)))
        assertFalse(queue.enqueue(request("c", 1)))
        assertFalse(queue.enqueue(request("oversized", 151)))
        assertEquals(200L, queue.bytesReserved)
    }

    @Test
    fun takesHighestPriorityAndPreservesFifoForTies() {
        val queue = BoundedAssetStreamingQueue(maxPending = 4, maxInFlight = 3)
        assertTrue(queue.enqueue(request("first", priority = 2)))
        assertTrue(queue.enqueue(request("second", priority = 5)))
        assertTrue(queue.enqueue(request("third", priority = 5)))
        assertEquals("second", queue.takeNext()!!.key)
        assertEquals("third", queue.takeNext()!!.key)
        assertEquals("first", queue.takeNext()!!.key)
    }

    @Test
    fun inFlightLimitAndCompletionReleaseReservationsExactlyOnce() {
        val queue = BoundedAssetStreamingQueue(maxPending = 3, maxInFlight = 1)
        assertTrue(queue.enqueue(request("mesh", 120)))
        assertTrue(queue.enqueue(request("texture", 80)))
        assertEquals("mesh", queue.takeNext()!!.key)
        assertNull(queue.takeNext())
        assertEquals(200L, queue.bytesReserved)
        assertFalse(queue.complete("mesh", 121))
        assertTrue(queue.complete("mesh", 100))
        assertFalse(queue.complete("mesh", 100))
        assertEquals(80L, queue.bytesReserved)
        assertEquals("texture", queue.takeNext()!!.key)
    }

    @Test
    fun cancellationReleasesQueuedAndActiveReservations() {
        val queue = BoundedAssetStreamingQueue(maxPending = 3, maxInFlight = 2)
        assertTrue(queue.enqueue(request("queued", 50, priority = 0)))
        assertTrue(queue.enqueue(request("active", 70, priority = 1)))
        assertEquals("active", queue.takeNext()!!.key)
        assertTrue(queue.cancel("queued"))
        assertTrue(queue.cancel("active"))
        assertFalse(queue.cancel("active"))
        assertEquals(0L, queue.bytesReserved)
        assertEquals(0, queue.queuedCount)
        assertEquals(0, queue.inFlightCount)
    }

    @Test
    fun sceneEpochCancellationRemovesOnlyMatchingWork() {
        val queue = BoundedAssetStreamingQueue(maxPending = 4, maxInFlight = 2)
        assertTrue(queue.enqueue(request("old-active", 30, epoch = 3)))
        assertTrue(queue.enqueue(request("old-queued", 10, epoch = 3)))
        assertTrue(queue.enqueue(request("new-queued", 20, epoch = 4)))
        assertEquals("old-active", queue.takeNext()!!.key)
        assertEquals(2, queue.cancelSceneEpoch(3))
        assertEquals(1, queue.queuedCount)
        assertEquals(0, queue.inFlightCount)
        assertEquals(20L, queue.bytesReserved)
        assertEquals("new-queued", queue.takeNext()!!.key)
    }

    @Test
    fun duplicateKeysAndMalformedRequestsAreRejected() {
        val queue = BoundedAssetStreamingQueue()
        assertTrue(queue.enqueue(request("same")))
        assertFalse(queue.enqueue(request("same", epoch = 2)))
        assertFalse(queue.enqueue(request("bad", bytes = 0)))
        assertFalse(queue.enqueue(request("bad-priority", priority = 9)))
        assertFalse(queue.enqueue(request("bad-lod").copy(lod = 9)))
    }

    @Test
    fun clearResetsAllReservationsAndAllowsReuse() {
        val queue = BoundedAssetStreamingQueue()
        assertTrue(queue.enqueue(request("asset", 300)))
        assertTrue(queue.enqueue(request("running", 400)))
        assertEquals("asset", queue.takeNext()!!.key)
        queue.clear()
        assertEquals(0L, queue.bytesReserved)
        assertEquals(0, queue.queuedCount)
        assertEquals(0, queue.inFlightCount)
        assertTrue(queue.enqueue(request("new")))
    }
}
