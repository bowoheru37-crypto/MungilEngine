package com.example.engine

import java.util.PriorityQueue
import java.util.concurrent.atomic.AtomicLong

/**
 * Deterministic, offline-first AI foundation. This module intentionally has no
 * network, API-key, native-model, or heavyweight ML dependency.
 */
enum class LocalAiTier { RULES_ONLY, OPTIONAL_LOCAL_MODEL, OPTIONAL_CLOUD }
enum class ProviderState { UNAVAILABLE, AVAILABLE, CONNECTED, READY, QUEUED, COMPLETED, VERIFIED, BLOCKED }

data class GameSpec(
    val title: String,
    val genre: String,
    val platform: String,
    val perspective: String,
    val controls: List<String>,
    val mechanics: List<String>,
    val visualStyle: String,
    val audioStyle: String,
    val performanceTier: String,
    val userFacts: List<String>,
    val proposals: List<String>
)

data class KnowledgeRecord(
    val id: String,
    val domain: String,
    val title: String,
    val body: String,
    val source: String = "local",
    val license: String = "unknown",
    val version: String = "1",
    val tags: Set<String> = emptySet()
)

data class KnowledgeHit(val record: KnowledgeRecord, val score: Double)

data class ProviderDescriptor(
    val id: String,
    val capabilities: Set<String>,
    val state: ProviderState,
    val isLocal: Boolean,
    val isMetered: Boolean,
    val maxInputBytes: Int = 16_384
)

data class TaskNode(
    val id: String,
    val kind: String,
    val priority: Int,
    val dependencies: List<String> = emptyList(),
    val inputRefs: List<String> = emptyList(),
    val state: String = "pending"
)

data class AssetRecord(
    val id: String,
    val projectId: String,
    val kind: String,
    val mimeType: String,
    val byteSize: Long,
    val sha256: String,
    val license: String,
    val source: String,
    val variantOf: String? = null,
    val validationState: String = "pending"
)

class LocalAiCore(
    private val knowledge: LightweightKnowledgeIndex = LightweightKnowledgeIndex(),
    private val providers: LocalProviderRegistry = LocalProviderRegistry()
) {
    fun parsePrompt(prompt: String, deviceTier: String = "eco"): GameSpec {
        require(prompt.length <= MAX_PROMPT_CHARS) {
            "Prompt exceeds the $MAX_PROMPT_CHARS character limit."
        }
        val raw = prompt.trim()
        val text = raw.lowercase()
        val tier = deviceTier.trim().take(MAX_DEVICE_TIER_CHARS).ifBlank { "eco" }
        val genre = when {
            text.hasAny("platformer", "platform game", "lompat") -> "platformer"
            text.hasAny("rpg", "role playing", "role-playing") -> "rpg"
            text.hasAny("racing", "balapan", "driving") -> "racing"
            text.hasAny("tower defense", "tower-defense") -> "tower-defense"
            text.hasAny("puzzle", "teka teki", "match 3", "match-3") -> "puzzle"
            text.hasAny("shooter", "tembak", "shooting") -> "shooter"
            text.hasAny("runner", "endless run", "lari") -> "runner"
            text.hasAny("strategy", "strategi") -> "strategy"
            else -> "arcade"
        }
        val perspective = when {
            text.hasAny("first person", "fps", "orang pertama") -> "first-person"
            text.hasAny("isometric", "isometrik") -> "isometric"
            text.hasAny("top down", "top-down", "dari atas") -> "top-down"
            text.hasAny("side scroll", "side-scrolling", "samping") -> "side-view"
            text.hasAny("2.5d", "pseudo 3d", "fake 3d") -> "2.5d"
            text.hasAny("3d", "three dimensional") -> "3d"
            else -> "2d"
        }
        val platform = if (text.hasAny("android", "mobile", "hp", "ponsel")) "mobile" else "browser"
        val controls = buildList {
            if (platform == "mobile") add("touch") else add("keyboard")
            if (text.hasAny("gamepad", "controller", "joystick")) add("gamepad")
        }
        val mechanics = listOf(
            "movement" to listOf("move", "movement", "bergerak", "jalan", "lari"),
            "jump" to listOf("jump", "lompat"),
            "combat" to listOf("combat", "attack", "serang", "tembak"),
            "collect" to listOf("collect", "coin", "item", "kumpulkan"),
            "progression" to listOf("level", "stage", "chapter", "upgrade")
        ).filter { (_, words) -> text.hasAny(*words.toTypedArray()) }.map { it.first }
            .ifEmpty { listOf("movement", "objective", "progression") }
        val visual = when {
            text.hasAny("pixel", "pixel art", "8-bit", "16-bit") -> "pixel-art"
            text.hasAny("low poly", "low-poly") -> "low-poly"
            text.hasAny("anime", "manga") -> "anime"
            text.hasAny("realistic", "realistis") -> "stylized-realistic"
            else -> "clean-stylized"
        }
        val audio = when {
            text.hasAny("chiptune", "8-bit music") -> "chiptune"
            text.hasAny("orchestral", "orkestra") -> "orchestral"
            text.hasAny("ambient", "atmospheric") -> "ambient"
            else -> "procedural-lightweight"
        }
        val title = raw.split(Regex("\\s+")).take(5).joinToString(" ")
            .take(48).ifBlank { "MUNGIL Starter Game" }
        return GameSpec(
            title = title,
            genre = genre,
            platform = platform,
            perspective = perspective,
            controls = controls,
            mechanics = mechanics,
            visualStyle = visual,
            audioStyle = audio,
            performanceTier = tier,
            userFacts = listOf("prompt:$raw", "platform:$platform", "genre:$genre"),
            proposals = listOf("Use Canvas2D fallback", "Keep initial scene and assets within the selected device tier")
        )
    }

    fun retrieve(query: String, limit: Int = 5): List<KnowledgeHit> = knowledge.search(query, limit)

    fun plan(spec: GameSpec): List<TaskNode> = listOf(
        TaskNode("spec", "normalize-spec", 100),
        TaskNode("knowledge", "retrieve-knowledge", 90, listOf("spec")),
        TaskNode("scene", "build-scene-blueprint", 80, listOf("spec", "knowledge")),
        TaskNode("assets", "resolve-or-create-assets", 70, listOf("scene")),
        TaskNode("game", "assemble-game", 60, listOf("scene", "assets")),
        TaskNode("qa", "validate-and-optimize", 50, listOf("game")),
        TaskNode("export", "export-static-game", 40, listOf("qa"))
    )

    fun selectProvider(capability: String, allowMetered: Boolean = false): ProviderDescriptor? =
        providers.select(capability, allowMetered)

    companion object {
        const val MAX_PROMPT_CHARS = 4_096
        const val MAX_DEVICE_TIER_CHARS = 24
    }
}

class LightweightKnowledgeIndex(records: List<KnowledgeRecord> = emptyList()) {
    private val documents = ArrayList<KnowledgeRecord>()

    init {
        records.take(MAX_RECORDS).forEach(::add)
    }

    @Synchronized
    fun add(record: KnowledgeRecord) {
        require(record.id.isNotBlank() && record.id.length <= 96) { "Knowledge record id is invalid." }
        require(record.domain.length <= 64 && record.title.length <= 256) { "Knowledge metadata is too long." }
        require(record.body.length <= MAX_BODY_CHARS) { "Knowledge record body is too long." }
        require(record.source.length <= 256 && record.license.length <= 128 && record.version.length <= 64) {
            "Knowledge provenance metadata is too long."
        }
        require(record.tags.size <= MAX_TAGS && record.tags.all { it.length <= 48 }) {
            "Knowledge record tags exceed the configured limit."
        }
        documents.removeAll { it.id == record.id }
        if (documents.size >= MAX_RECORDS) documents.removeAt(0)
        documents.add(record.copy(tags = record.tags.toSet()))
    }

    @Synchronized
    fun search(query: String, limit: Int = 5): List<KnowledgeHit> {
        if (limit <= 0 || documents.isEmpty() || query.length > MAX_QUERY_CHARS) return emptyList()
        val terms = tokenize(query).toSet()
        if (terms.isEmpty()) return emptyList()
        val corpus = documents.map { tokenize(it.title + " " + it.body + " " + it.tags.joinToString(" ")) }
        val avgLength = corpus.map { it.size }.average().coerceAtLeast(1.0)
        val scored = documents.mapIndexed { index, record ->
            val tokens = corpus[index]
            val frequencies = tokens.groupingBy { it }.eachCount()
            val score = terms.sumOf { term ->
                val tf = frequencies[term] ?: 0
                if (tf == 0) 0.0 else {
                    val df = corpus.count { term in it }.coerceAtLeast(1)
                    val idf = kotlin.math.ln(1.0 + (documents.size - df + 0.5) / (df + 0.5))
                    val lengthNorm = 1.2 * (1.0 - 0.75 + 0.75 * tokens.size / avgLength)
                    idf * (tf * 2.2) / (tf + lengthNorm)
                }
            }
            KnowledgeHit(record, score)
        }
        return scored.filter { it.score > 0.0 }.sortedByDescending { it.score }.take(limit.coerceAtMost(MAX_RESULTS))
    }

    @Synchronized
    fun remove(id: String): Boolean = documents.removeAll { it.id == id }

    @Synchronized
    fun size(): Int = documents.size

    private fun tokenize(value: String): List<String> =
        value.lowercase().split(Regex("[^\\p{L}\\p{N}]+"))
            .asSequence().filter { it.length > 1 }.take(MAX_QUERY_TOKENS).toList()

    companion object {
        const val MAX_RECORDS = 256
        const val MAX_BODY_CHARS = 4_096
        const val MAX_TAGS = 32
        const val MAX_QUERY_CHARS = 512
        const val MAX_QUERY_TOKENS = 128
        const val MAX_RESULTS = 10
    }
}

class LocalProviderRegistry {
    private val entries = LinkedHashMap<String, ProviderDescriptor>()

    @Synchronized
    fun register(provider: ProviderDescriptor) {
        require(provider.id.isNotBlank() && provider.id.length <= 96)
        require(provider.capabilities.size <= 32 && provider.capabilities.all { it.isNotBlank() && it.length <= 64 })
        require(provider.maxInputBytes in 1..1_048_576)
        entries[provider.id] = provider.copy(capabilities = provider.capabilities.toSet())
    }

    @Synchronized
    fun updateState(id: String, state: ProviderState) {
        val current = entries[id] ?: return
        entries[id] = current.copy(state = state)
    }

    @Synchronized
    fun list(): List<ProviderDescriptor> = entries.values.toList()

    @Synchronized
    fun select(capability: String, allowMetered: Boolean = false): ProviderDescriptor? =
        entries.values
            .filter { capability in it.capabilities }
            .filter { it.state == ProviderState.READY || it.state == ProviderState.CONNECTED }
            .filter { allowMetered || !it.isMetered }
            .sortedWith(compareByDescending<ProviderDescriptor> { it.isLocal }.thenBy { it.id })
            .firstOrNull()
}

class BoundedTaskQueue(private val capacity: Int = 32) {
    private val sequence = AtomicLong(0)
    private val queue = PriorityQueue<QueuedTask>(
        compareByDescending<QueuedTask> { it.task.priority }.thenBy { it.sequence }
    )
    private val knownIds = HashSet<String>()

    init { require(capacity in 1..MAX_CAPACITY) }

    @Synchronized
    fun offer(task: TaskNode): Boolean {
        if (task.id.isBlank() || task.id.length > 128 || task.kind.isBlank() || task.kind.length > 64) return false
        if (task.dependencies.size > MAX_DEPENDENCIES || task.inputRefs.size > MAX_INPUT_REFS) return false
        if (queue.size >= capacity || !knownIds.add(task.id)) return false
        queue.add(QueuedTask(sequence.incrementAndGet(), task))
        return true
    }

    @Synchronized
    fun cancel(taskId: String): Boolean {
        val removed = queue.removeIf { it.task.id == taskId }
        if (removed) knownIds.remove(taskId)
        return removed
    }

    @Synchronized
    fun poll(): TaskNode? {
        val next = queue.poll() ?: return null
        knownIds.remove(next.task.id)
        return next.task
    }

    @Synchronized
    fun size(): Int = queue.size

    private data class QueuedTask(val sequence: Long, val task: TaskNode)

    companion object {
        const val MAX_CAPACITY = 256
        const val MAX_DEPENDENCIES = 32
        const val MAX_INPUT_REFS = 64
    }
}

private fun String.hasAny(vararg values: String): Boolean = values.any { contains(it) }
