package ai.mungil.engine

/**
 * RUN77 boundary between deterministic NPC intent and authoritative world systems.
 * The bridge never moves entities, resolves collisions, applies damage, mutates
 * inventory, or plays animation itself. Those operations remain owned by engine
 * systems and are invoked only by a registered command consumer.
 */
enum class NpcWorldCommandKind3D {
    STOP_MOVEMENT, MOVE_TO, PATROL, FOLLOW, GUARD, INVESTIGATE, FLEE,
    ATTACK, DEFEND, HELP, TALK, TRADE, INTERACT, SCAVENGE, TRACK,
    STEALTH_APPROACH, SEEK_SHADE, REST
}

data class NpcWorldCommand3D(
    val npcId: String,
    val kind: NpcWorldCommandKind3D,
    val targetEntity: Int,
    val priority: Int,
    val mood: NpcMood3D,
    val decisionTick: Long,
    val reasonCode: String
) {
    private fun requiresTarget(): Boolean = when (kind) {
        NpcWorldCommandKind3D.ATTACK, NpcWorldCommandKind3D.HELP,
        NpcWorldCommandKind3D.FOLLOW, NpcWorldCommandKind3D.TALK, NpcWorldCommandKind3D.TRADE,
        NpcWorldCommandKind3D.INTERACT, NpcWorldCommandKind3D.SCAVENGE,
        NpcWorldCommandKind3D.TRACK, NpcWorldCommandKind3D.STEALTH_APPROACH -> true
        else -> false
    }

    fun isValid(): Boolean =
        npcId.isNotBlank() && npcId.length <= 64 && npcId.none { it.isISOControl() } &&
            targetEntity >= -1 && (!requiresTarget() || targetEntity >= 0) &&
            priority in 0..100 && decisionTick >= 0L &&
            reasonCode.length in 1..48 &&
            reasonCode.all { it.isLetterOrDigit() || it == '-' || it == '_' }
}

/** Converts intent to a bounded command; authoritative systems validate targets again. */
object NpcIntentWorldBridge3D {
    fun translate(intent: NpcIntent3D): NpcWorldCommand3D? {
        // Reject malformed or oversized AI output before mapping it into the world queue.
        if (intent.npcId.isBlank() || intent.npcId.length > 64 ||
            intent.npcId.any { it.isISOControl() } ||
            intent.targetEntity < -1 || intent.utility !in 0..100 ||
            intent.decisionTick < 0L || intent.reasonCode.length !in 1..48 ||
            !intent.reasonCode.all { it.isLetterOrDigit() || it == '-' || it == '_' }) return null

        val kind = when (intent.action) {
            NpcAction3D.IDLE -> NpcWorldCommandKind3D.REST
            NpcAction3D.PATROL -> NpcWorldCommandKind3D.PATROL
            NpcAction3D.MOVE_TO -> NpcWorldCommandKind3D.MOVE_TO
            NpcAction3D.FOLLOW -> NpcWorldCommandKind3D.FOLLOW
            NpcAction3D.GUARD -> NpcWorldCommandKind3D.GUARD
            NpcAction3D.INVESTIGATE -> NpcWorldCommandKind3D.INVESTIGATE
            NpcAction3D.TALK -> NpcWorldCommandKind3D.TALK
            NpcAction3D.TRADE -> NpcWorldCommandKind3D.TRADE
            NpcAction3D.ATTACK -> NpcWorldCommandKind3D.ATTACK
            NpcAction3D.DEFEND -> NpcWorldCommandKind3D.DEFEND
            NpcAction3D.FLEE -> NpcWorldCommandKind3D.FLEE
            NpcAction3D.HELP -> NpcWorldCommandKind3D.HELP
            NpcAction3D.INTERACT -> NpcWorldCommandKind3D.INTERACT
            NpcAction3D.SCAVENGE -> NpcWorldCommandKind3D.SCAVENGE
            NpcAction3D.TRACK -> NpcWorldCommandKind3D.TRACK
            NpcAction3D.STEALTH_APPROACH -> NpcWorldCommandKind3D.STEALTH_APPROACH
            NpcAction3D.SEEK_SHADE -> NpcWorldCommandKind3D.SEEK_SHADE
        }

        return NpcWorldCommand3D(
            npcId = intent.npcId,
            kind = kind,
            targetEntity = intent.targetEntity,
            priority = intent.utility,
            mood = intent.mood,
            decisionTick = intent.decisionTick,
            reasonCode = intent.reasonCode
        ).takeIf { it.isValid() }
    }
}

/**
 * Fixed-capacity single-simulation-thread queue. Overflow rejects the newest
 * command and increments a counter; it never silently overwrites an older command.
 */
class NpcWorldCommandQueue3D(capacity: Int = DEFAULT_CAPACITY) {
    private val entries: Array<NpcWorldCommand3D?>
    private var readIndex = 0
    private var writeIndex = 0
    private var count = 0
    var rejectedCount: Long = 0
        private set

    init {
        require(capacity in 1..MAX_CAPACITY)
        entries = arrayOfNulls(capacity)
    }

    val size: Int get() = count
    val remainingCapacity: Int get() = entries.size - count

    fun offer(command: NpcWorldCommand3D): Boolean {
        if (!command.isValid() || count == entries.size) {
            rejectedCount++
            return false
        }
        entries[writeIndex] = command
        writeIndex = (writeIndex + 1) % entries.size
        count++
        return true
    }

    fun poll(): NpcWorldCommand3D? {
        if (count == 0) return null
        val result = entries[readIndex]
        entries[readIndex] = null
        readIndex = (readIndex + 1) % entries.size
        count--
        return result
    }

    fun clear() {
        entries.fill(null)
        readIndex = 0
        writeIndex = 0
        count = 0
    }

    companion object {
        const val DEFAULT_CAPACITY = 128
        const val MAX_CAPACITY = 1_024
    }
}

/** Consumer adapter implemented by navigation/combat/social/inventory systems. */
fun interface NpcWorldCommandConsumer3D {
    /** Return true only when the owning system accepted the command. */
    fun accept(command: NpcWorldCommand3D): Boolean
}

/**
 * Simulation-side dispatcher. Call from the fixed simulation update, never from
 * the renderer. A hard drain budget prevents a burst of NPC decisions monopolizing
 * one tick. Consumer implementations must be non-blocking and must not run LLMs.
 */
class NpcWorldCommandDispatcher3D(
    private val queue: NpcWorldCommandQueue3D = NpcWorldCommandQueue3D()
) {
    fun enqueue(intent: NpcIntent3D): Boolean {
        val command = NpcIntentWorldBridge3D.translate(intent) ?: return false
        return queue.offer(command)
    }

    fun dispatch(consumer: NpcWorldCommandConsumer3D, budget: Int = DEFAULT_DISPATCH_BUDGET): Int {
        if (budget <= 0) return 0
        val limit = budget.coerceAtMost(MAX_DISPATCH_BUDGET)
        var attempted = 0
        var accepted = 0
        while (attempted < limit) {
            val command = queue.poll() ?: break
            attempted++
            if (consumer.accept(command)) accepted++
        }
        return accepted
    }

    fun queuedCommands(): Int = queue.size
    fun rejectedCommands(): Long = queue.rejectedCount
    fun clear() = queue.clear()

    companion object {
        const val DEFAULT_DISPATCH_BUDGET = 8
        const val MAX_DISPATCH_BUDGET = 64
    }
}

/** World events are fed back into bounded NPC memory after authoritative validation. */
object NpcWorldMemoryBridge3D {
    fun record(
        agent: NpcAgent3D,
        eventKind: String,
        subjectEntity: Int,
        value: Int,
        simulationTick: Long
    ): Boolean {
        if (eventKind.isBlank() || eventKind.length > 32 ||
            eventKind.any { it.isISOControl() } || subjectEntity < -1 ||
            value !in -100..100 || simulationTick < 0L) return false
        return agent.remember(eventKind, subjectEntity, value, simulationTick)
    }
}
