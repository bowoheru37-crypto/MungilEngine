package com.example.engine

/**
 * Fixed-capacity MPSC command queue for renderer control-plane work.
 *
 * Producers may enqueue from asset workers. The consumer is bound once to the
 * graphics-context thread and drains a bounded number of commands per frame.
 * Queue operations never wait for capacity and never perform GPU work.
 */
enum class RenderCommandType { CREATE, UPDATE, RELEASE, RESTORE }

data class RenderResourceCommand(
    val type: RenderCommandType,
    val handle: RenderResourceHandle,
    val contextGeneration: Int,
    val byteCost: Int = 0
) {
    fun isValid(): Boolean = contextGeneration > 0 && byteCost >= 0 &&
        (type != RenderCommandType.CREATE || byteCost > 0)
}

class RenderCommandQueue(capacity: Int = 128) {
    private val entries: Array<RenderResourceCommand?> = arrayOfNulls(capacity)
    private var head = 0
    private var tail = 0
    private var count = 0
    private var closed = false
    private var consumerThreadId = 0L

    init { require(capacity in 1..8192) }

    val capacity: Int get() = entries.size

    @Synchronized
    fun bindConsumerThread(): Boolean {
        val current = Thread.currentThread().id
        if (consumerThreadId == 0L) {
            consumerThreadId = current
            return true
        }
        return consumerThreadId == current
    }

    /** Non-blocking bounded enqueue. False means closed, malformed or full. */
    @Synchronized
    fun offer(command: RenderResourceCommand): Boolean {
        if (closed || !command.isValid() || count == entries.size) return false
        entries[tail] = command
        tail = (tail + 1) % entries.size
        count++
        return true
    }

    /**
     * Executes at most maxCommands on the bound consumer thread.
     * A command is removed before callback execution; callback failure does not
     * poison the queue and is propagated to the caller for explicit handling.
     */
    fun drain(maxCommands: Int, execute: (RenderResourceCommand) -> Unit): Int {
        require(maxCommands >= 0)
        check(consumerThreadId != 0L && consumerThreadId == Thread.currentThread().id) {
            "Render commands must be drained by the bound graphics-context thread."
        }
        var processed = 0
        while (processed < maxCommands) {
            val command = synchronized(this) {
                if (count == 0) null else {
                    val next = entries[head]
                    entries[head] = null
                    head = (head + 1) % entries.size
                    count--
                    next
                }
            } ?: break
            execute(command)
            processed++
        }
        return processed
    }

    @Synchronized
    fun size(): Int = count

    /** Stop accepting work and discard queued commands during backend shutdown. */
    @Synchronized
    fun closeAndClear(): Int {
        closed = true
        val discarded = count
        while (count > 0) {
            entries[head] = null
            head = (head + 1) % entries.size
            count--
        }
        tail = head
        return discarded
    }

    @Synchronized
    fun isClosed(): Boolean = closed
}
