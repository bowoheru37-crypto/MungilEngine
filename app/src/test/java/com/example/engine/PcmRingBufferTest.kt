package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.atomic.AtomicReference
import kotlin.concurrent.thread

class PcmRingBufferTest {
    @Test
    fun rejectsUnboundedOrNonPowerOfTwoCapacity() {
        assertInvalid { PcmRingBuffer(0) }
        assertInvalid { PcmRingBuffer(3) }
        assertInvalid { PcmRingBuffer((1 shl 20) + 1) }
    }

    @Test
    fun writesAndReadsWithPartialRanges() {
        val ring = PcmRingBuffer(8)
        val source = shortArrayOf(90, 10, 20, 30, 80)
        val destination = ShortArray(6)

        assertEquals(3, ring.write(source, offset = 1, length = 3))
        assertEquals(3, ring.availableToRead())
        assertEquals(5, ring.availableToWrite())
        assertEquals(3, ring.read(destination, offset = 2, length = 3))
        assertEquals(10.toShort(), destination[2])
        assertEquals(20.toShort(), destination[3])
        assertEquals(30.toShort(), destination[4])
        assertEquals(0, ring.availableToRead())
    }

    @Test
    fun fullRingDropsNewSamplesWithoutOverwritingUnreadData() {
        val ring = PcmRingBuffer(4)
        assertEquals(4, ring.write(shortArrayOf(1, 2, 3, 4, 5, 6)))
        assertEquals(2L, ring.droppedSampleCount())
        val out = ShortArray(4)
        assertEquals(4, ring.read(out))
        assertTrue(out.contentEquals(shortArrayOf(1, 2, 3, 4)))
    }

    @Test
    fun wrapsAroundAndPreservesFifoOrder() {
        val ring = PcmRingBuffer(4)
        val first = ShortArray(3)
        assertEquals(3, ring.write(shortArrayOf(1, 2, 3)))
        assertEquals(2, ring.read(first, length = 2))
        assertEquals(3, ring.write(shortArrayOf(4, 5, 6)))
        val out = ShortArray(4)
        assertEquals(4, ring.read(out))
        assertTrue(out.contentEquals(shortArrayOf(3, 4, 5, 6)))
    }

    @Test
    fun emptyReadsCountUnderrunAndResetClearsCounters() {
        val ring = PcmRingBuffer(4)
        assertEquals(0, ring.read(ShortArray(3)))
        assertEquals(3L, ring.underrunSampleCount())
        assertEquals(2, ring.write(shortArrayOf(7, 8)))
        ring.reset()
        assertEquals(0, ring.availableToRead())
        assertEquals(0L, ring.droppedSampleCount())
        assertEquals(0L, ring.underrunSampleCount())
    }

    @Test
    fun singleProducerConsumerStressPreservesEverySample() {
        val ring = PcmRingBuffer(1024)
        val total = 200_000
        val failure = AtomicReference<Throwable?>(null)
        val producer = thread(start = true) {
            try {
                var next = 0
                val chunk = ShortArray(127)
                while (next < total) {
                    val writable = minOf(chunk.size, total - next, ring.availableToWrite())
                    if (writable == 0) {
                        Thread.yield()
                        continue
                    }
                    for (i in 0 until writable) chunk[i] = (next + i).toShort()
                    val accepted = ring.write(chunk, length = writable)
                    if (accepted != writable) throw AssertionError("SPSC producer lost writable capacity")
                    next += accepted
                }
            } catch (error: Throwable) {
                failure.compareAndSet(null, error)
            }
        }
        val consumer = thread(start = true) {
            try {
                var received = 0
                val chunk = ShortArray(113)
                while (received < total) {
                    val count = ring.read(chunk)
                    for (i in 0 until count) {
                        assertEquals(received.toShort(), chunk[i])
                        received++
                    }
                    if (count == 0) Thread.yield()
                }
            } catch (error: Throwable) {
                failure.compareAndSet(null, error)
            }
        }
        producer.join()
        consumer.join()
        failure.get()?.let { throw AssertionError("SPSC stress test failed", it) }
        assertEquals(0, ring.availableToRead())
        assertEquals(0L, ring.droppedSampleCount())
    }

    private fun assertInvalid(block: () -> Unit) {
        try {
            block()
            throw AssertionError("Expected IllegalArgumentException")
        } catch (_: IllegalArgumentException) {
            // Expected validation failure.
        }
    }
}
