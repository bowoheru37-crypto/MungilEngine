package com.example.engine

import java.util.concurrent.atomic.AtomicLong

/**
 * Fixed-capacity single-producer/single-consumer PCM transport.
 *
 * The producer exclusively calls [write], the consumer exclusively calls [read].
 * Atomic sequence publication provides visibility between those two threads.
 * The ring never overwrites unread samples and never allocates after construction.
 *
 * [reset] is only safe while producer and consumer are both stopped.
 */
internal class PcmRingBuffer(capacity: Int) {
    private val samples: ShortArray
    private val mask: Int
    private val writeSequence = AtomicLong(0L)
    private val readSequence = AtomicLong(0L)
    private val droppedSamples = AtomicLong(0L)
    private val underrunSamples = AtomicLong(0L)

    val capacity: Int
        get() = samples.size

    init {
        require(capacity in MIN_CAPACITY..MAX_CAPACITY) { "PCM capacity out of bounds" }
        require(capacity and (capacity - 1) == 0) { "PCM capacity must be a power of two" }
        samples = ShortArray(capacity)
        mask = capacity - 1
    }

    /** Writes as many samples as fit; returns the number accepted. */
    fun write(source: ShortArray, offset: Int = 0, length: Int = source.size - offset): Int {
        require(offset >= 0 && length >= 0 && offset <= source.size - length) {
            "Invalid source range"
        }
        if (length == 0) return 0

        val writeAt = writeSequence.get()
        val readAt = readSequence.get()
        val used = writeAt - readAt
        check(used in 0L..capacity.toLong()) { "PCM ring sequence invariant violated" }
        val writable = minOf(length.toLong(), capacity.toLong() - used).toInt()

        for (i in 0 until writable) {
            samples[((writeAt + i) and mask.toLong()).toInt()] = source[offset + i]
        }
        if (writable > 0) writeSequence.set(writeAt + writable)
        if (writable < length) droppedSamples.addAndGet((length - writable).toLong())
        return writable
    }

    /** Reads available samples; returns the number copied into [destination]. */
    fun read(destination: ShortArray, offset: Int = 0, length: Int = destination.size - offset): Int {
        require(offset >= 0 && length >= 0 && offset <= destination.size - length) {
            "Invalid destination range"
        }
        if (length == 0) return 0

        val readAt = readSequence.get()
        val writeAt = writeSequence.get()
        val available = writeAt - readAt
        check(available in 0L..capacity.toLong()) { "PCM ring sequence invariant violated" }
        val readable = minOf(length.toLong(), available).toInt()

        for (i in 0 until readable) {
            destination[offset + i] = samples[((readAt + i) and mask.toLong()).toInt()]
        }
        if (readable > 0) readSequence.set(readAt + readable)
        if (readable < length) underrunSamples.addAndGet((length - readable).toLong())
        return readable
    }

    fun availableToRead(): Int =
        (writeSequence.get() - readSequence.get()).toInt().coerceIn(0, capacity)

    fun availableToWrite(): Int = capacity - availableToRead()

    fun droppedSampleCount(): Long = droppedSamples.get()

    /** Counts requested samples that were unavailable during read calls. */
    fun underrunSampleCount(): Long = underrunSamples.get()

    /** Call only after both producer and consumer have stopped. */
    fun reset() {
        readSequence.set(0L)
        writeSequence.set(0L)
        droppedSamples.set(0L)
        underrunSamples.set(0L)
    }

    private companion object {
        const val MIN_CAPACITY = 2
        const val MAX_CAPACITY = 1 shl 20
    }
}
