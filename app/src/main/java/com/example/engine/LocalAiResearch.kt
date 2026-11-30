package com.example.engine

import java.security.MessageDigest

/** Bounded, auditable research ingestion. Network/source adapters remain outside LocalAiCore. */
enum class ResearchStatus { CANDIDATE, ACCEPTED, REJECTED, EXPIRED, SUPERSEDED }

data class ResearchCandidate(
    val id: String, val domain: String, val title: String, val content: String,
    val sourceUrl: String, val publisher: String, val revision: String, val license: String,
    val publishedAtEpochMillis: Long?, val retrievedAtEpochMillis: Long,
    val trustScore: Double, val relevanceScore: Double, val noveltyScore: Double,
    val evidenceCount: Int = 1, val manuallyReviewed: Boolean = false, val tags: Set<String> = emptySet()
)

data class CuratedKnowledge(
    val id: String, val domain: String, val title: String, val content: String,
    val sourceUrl: String, val publisher: String, val revision: String, val license: String,
    val contentSha256: String, val retrievedAtEpochMillis: Long, val expiresAtEpochMillis: Long,
    val qualityScore: Double, val status: ResearchStatus, val tags: Set<String>
) {
    fun toKnowledgeRecord() = KnowledgeRecord(
        id, domain, title, content, sourceUrl, license, revision, tags + setOf("curated", "research")
    )
}

data class CurationDecision(val status: ResearchStatus, val score: Double, val reason: String, val record: CuratedKnowledge? = null)

data class ResearchPolicy(
    val minimumTrust: Double = 0.72, val minimumRelevance: Double = 0.55,
    val minimumNovelty: Double = 0.10, val minimumQuality: Double = 0.68,
    val maxAgeMillis: Long = 180L * 24 * 60 * 60 * 1000,
    val maxContentChars: Int = 8_192, val maxRecords: Int = 512
) {
    init {
        require(minimumTrust in 0.0..1.0 && minimumRelevance in 0.0..1.0)
        require(minimumNovelty in 0.0..1.0 && minimumQuality in 0.0..1.0)
        require(maxAgeMillis > 0 && maxContentChars in 256..65_536 && maxRecords in 1..4_096)
    }
}

/** Deterministic triage heuristic; a score is not proof of truth. */
class ResearchCurator(private val policy: ResearchPolicy = ResearchPolicy()) {
    fun curate(candidate: ResearchCandidate, nowEpochMillis: Long): CurationDecision {
        val invalid = validate(candidate, nowEpochMillis)
        if (invalid != null) return CurationDecision(ResearchStatus.REJECTED, 0.0, invalid)

        val freshness = (1.0 - ((nowEpochMillis - candidate.retrievedAtEpochMillis).toDouble() /
            policy.maxAgeMillis).coerceIn(0.0, 1.0))
        val evidence = candidate.evidenceCount.coerceIn(1, 5) / 5.0
        val score = (candidate.trustScore * 0.35 + candidate.relevanceScore * 0.30 +
            candidate.noveltyScore * 0.15 + freshness * 0.10 + evidence * 0.10).coerceIn(0.0, 1.0)

        if (candidate.trustScore < policy.minimumTrust) return reject(score, "Source trust below policy threshold.")
        if (candidate.relevanceScore < policy.minimumRelevance) return reject(score, "Research is not sufficiently relevant.")
        if (candidate.noveltyScore < policy.minimumNovelty) return reject(score, "No meaningful new information.")
        if (score < policy.minimumQuality) return reject(score, "Combined quality score below policy threshold.")

        val record = CuratedKnowledge(
            candidate.id, candidate.domain, candidate.title, candidate.content, candidate.sourceUrl,
            candidate.publisher, candidate.revision, candidate.license, sha256(candidate.content),
            candidate.retrievedAtEpochMillis, candidate.retrievedAtEpochMillis + policy.maxAgeMillis,
            score, ResearchStatus.ACCEPTED, candidate.tags.toSet()
        )
        return CurationDecision(ResearchStatus.ACCEPTED, score, "Passed deterministic curation gates.", record)
    }

    private fun reject(score: Double, reason: String) =
        CurationDecision(ResearchStatus.REJECTED, score, reason)

    private fun validate(c: ResearchCandidate, now: Long): String? {
        if (c.id.isBlank() || c.id.length > 96) return "Invalid record id."
        if (c.domain.isBlank() || c.domain.length > 64) return "Invalid domain."
        if (c.title.isBlank() || c.title.length > 256) return "Invalid title."
        if (c.content.isBlank() || c.content.length > policy.maxContentChars) return "Content is empty or exceeds policy."
        if (c.publisher.isBlank() || c.publisher.length > 160) return "Publisher provenance is missing."
        if (c.revision.isBlank() || c.revision.length > 128) return "Immutable revision is required."
        if (c.license.isBlank() || c.license.equals("unknown", true)) return "Reviewed license is required."
        val uri = runCatching { java.net.URI(c.sourceUrl) }.getOrNull() ?: return "Source URL is invalid."
        if (uri.scheme != "https" || uri.host.isNullOrBlank() || uri.userInfo != null ||
            uri.query != null || uri.fragment != null) return "Source must be a canonical HTTPS URL."
        if (c.retrievedAtEpochMillis <= 0 || c.retrievedAtEpochMillis > now) return "Retrieval timestamp is invalid."
        if (now - c.retrievedAtEpochMillis > policy.maxAgeMillis) return "Candidate is stale."
        if (c.publishedAtEpochMillis != null &&
            (c.publishedAtEpochMillis <= 0 || c.publishedAtEpochMillis > now)) return "Publication timestamp is invalid."
        if (c.trustScore !in 0.0..1.0 || c.relevanceScore !in 0.0..1.0 || c.noveltyScore !in 0.0..1.0) return "Score must be within 0..1."
        if (c.evidenceCount !in 1..100) return "Evidence count is outside policy."
        if (c.tags.size > 32 || c.tags.any { it.isBlank() || it.length > 48 }) return "Invalid tags."
        return null
    }

    private fun sha256(value: String) = MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
}

interface ResearchKnowledgeRepository {
    fun upsert(record: CuratedKnowledge): Boolean
    fun find(id: String): CuratedKnowledge?
    fun active(nowEpochMillis: Long, limit: Int = 64): List<CuratedKnowledge>
    fun findDuplicate(contentSha256: String): CuratedKnowledge?
    fun expiredIds(nowEpochMillis: Long): List<String>
    fun prune(nowEpochMillis: Long): Int
    fun size(): Int
}

/** In-memory bounded implementation; app persistence can implement this contract with Room/SQLite. */
class BoundedResearchKnowledgeRepository(private val capacity: Int = 512) : ResearchKnowledgeRepository {
    private val records = LinkedHashMap<String, CuratedKnowledge>()
    init { require(capacity in 1..4_096) }

    @Synchronized override fun upsert(record: CuratedKnowledge): Boolean {
        if (record.status != ResearchStatus.ACCEPTED || record.contentSha256.length != 64) return false
        val duplicate = records.values.firstOrNull { it.contentSha256 == record.contentSha256 && it.id != record.id }
        if (duplicate != null && duplicate.qualityScore >= record.qualityScore) return false
        if (duplicate != null) records.remove(duplicate.id)
        records.remove(record.id)
        if (records.size >= capacity) {
            val weakest = records.values.minByOrNull { it.qualityScore } ?: return false
            if (weakest.qualityScore > record.qualityScore) return false
            records.remove(weakest.id)
        }
        records[record.id] = record
        return true
    }

    @Synchronized override fun find(id: String) = records[id]
    @Synchronized override fun findDuplicate(contentSha256: String) =
        records.values.firstOrNull { it.contentSha256 == contentSha256 }
    @Synchronized override fun expiredIds(nowEpochMillis: Long) =
        records.values.filter { it.expiresAtEpochMillis <= nowEpochMillis }.map { it.id }
    @Synchronized override fun active(nowEpochMillis: Long, limit: Int): List<CuratedKnowledge> {
        if (limit <= 0) return emptyList()
        return records.values.asSequence()
            .filter { it.status == ResearchStatus.ACCEPTED && it.expiresAtEpochMillis > nowEpochMillis }
            .sortedByDescending { it.qualityScore }.take(limit.coerceAtMost(256)).toList()
    }
    @Synchronized override fun prune(nowEpochMillis: Long): Int {
        val expired = records.values.filter { it.expiresAtEpochMillis <= nowEpochMillis }.map { it.id }
        expired.forEach(records::remove)
        return expired.size
    }
    @Synchronized override fun size() = records.size
}

/** Only accepted, provenance-bearing records can enter the offline BM25 index. */
class LocalAiResearchPipeline(
    private val curator: ResearchCurator = ResearchCurator(),
    private val repository: ResearchKnowledgeRepository = BoundedResearchKnowledgeRepository(),
    private val index: LightweightKnowledgeIndex
) {
    fun ingest(candidate: ResearchCandidate, nowEpochMillis: Long): CurationDecision {
        val decision = curator.curate(candidate, nowEpochMillis)
        val record = decision.record ?: return decision
        val duplicate = repository.findDuplicate(record.contentSha256)
        if (!repository.upsert(record)) {
            return CurationDecision(ResearchStatus.REJECTED, decision.score, "Duplicate or lower-quality record was not promoted.")
        }
        if (duplicate != null && duplicate.id != record.id) index.remove(duplicate.id)
        index.add(record.toKnowledgeRecord())
        return decision
    }
    fun refreshIndex(nowEpochMillis: Long, limit: Int = 256): Int {
        repository.prune(nowEpochMillis)
        val active = repository.active(nowEpochMillis, limit)
        active.forEach { index.add(it.toKnowledgeRecord()) }
        return active.size
    }
    fun prune(nowEpochMillis: Long): Int {
        repository.expiredIds(nowEpochMillis).forEach(index::remove)
        return repository.prune(nowEpochMillis)
    }
}
