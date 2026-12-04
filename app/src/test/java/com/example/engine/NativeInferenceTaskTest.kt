package com.example.engine

import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import org.junit.Assert.*
import org.junit.Test

class NativeInferenceTaskTest {
    @Test fun queuedRequestCannotClearCancellationOfAnInFlightRequest() {
        val executor = Executors.newSingleThreadExecutor()
        val nativeCancelRequested = AtomicBoolean(false)
        val firstActive = AtomicBoolean(true)
        val resetCount = AtomicInteger(0)
        val firstStarted = CountDownLatch(1)
        val releaseFirst = CountDownLatch(1)
        val secondCompleted = CountDownLatch(1)
        val firstResult = AtomicBoolean(false)
        val secondResult = AtomicBoolean(false)

        fun resetNativeCancellation() {
            nativeCancelRequested.set(false)
            resetCount.incrementAndGet()
        }

        try {
            NativeInferenceTask.enqueue(
                executor = executor,
                isActive = { firstActive.get() },
                resetCancel = ::resetNativeCancellation,
                generate = {
                    firstStarted.countDown()
                    check(releaseFirst.await(5, TimeUnit.SECONDS))
                    "first"
                },
                onSuccess = { firstResult.set(true) },
                onFailure = { throw AssertionError(it) }
            )

            assertTrue("first inference did not start", firstStarted.await(5, TimeUnit.SECONDS))
            nativeCancelRequested.set(true)
            firstActive.set(false)

            NativeInferenceTask.enqueue(
                executor = executor,
                isActive = { true },
                resetCancel = ::resetNativeCancellation,
                generate = { "second" },
                onSuccess = {
                    secondResult.set(it == "second")
                    secondCompleted.countDown()
                },
                onFailure = { throw AssertionError(it) }
            )

            // The second request is queued behind the first; it must not reset
            // the native cancellation flag while the first decode still runs.
            assertTrue(nativeCancelRequested.get())
            assertEquals(1, resetCount.get())

            releaseFirst.countDown()
            assertTrue("second inference did not complete", secondCompleted.await(5, TimeUnit.SECONDS))
            assertFalse(firstResult.get())
            assertTrue(secondResult.get())
            assertFalse(nativeCancelRequested.get())
            assertEquals(2, resetCount.get())
        } finally {
            releaseFirst.countDown()
            executor.shutdownNow()
        }
    }
}
