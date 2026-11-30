package com.example.engine

import org.junit.Assert.*
import org.junit.Test

class LocalAiResearchTest {
    private val now = 1_800_000_000_000L
    private fun candidate(id: String = "android-rendering-v1", content: String =
        "Use adaptive resolution and bounded object pools on low-memory Android devices.",
        retrieved: Long = now) = ResearchCandidate(
        id, "android-performance", "Low-memory Android rendering", content,
        "https://developer.android.com/games/optimize", "Android Developers", "immutable-doc-revision-1",
        "documentation-terms-reviewed", now - 10_000, retrieved, 0.98, 0.95, 0.75,
        4, true, setOf("android", "performance", "adaptive")
    )

    @Test fun acceptsRecentResearchAndPromotesToOfflineIndex() {
        val index = LightweightKnowledgeIndex()
        val result = LocalAiResearchPipeline(index = index).ingest(candidate(), now)
        assertEquals(ResearchStatus.ACCEPTED, result.status)
        assertEquals(1, index.size())
        assertEquals("android-rendering-v1", index.search("adaptive resolution Android")[0].record.id)
    }
    @Test fun rejectsLowTrustUnknownLicenseAndHttpSources() {
        val curator = ResearchCurator()
        assertEquals(ResearchStatus.REJECTED, curator.curate(candidate().copy(trustScore = 0.2), now).status)
        assertEquals(ResearchStatus.REJECTED, curator.curate(candidate().copy(license = "unknown"), now).status)
        assertEquals(ResearchStatus.REJECTED, curator.curate(candidate().copy(sourceUrl = "http://example.com/a"), now).status)
    }
    @Test fun rejectsStaleResearch() {
        val stale = candidate(retrieved = now - ResearchPolicy().maxAgeMillis - 1)
        assertEquals(ResearchStatus.REJECTED, ResearchCurator().curate(stale, now).status)
    }
    @Test fun repositoryDeduplicatesIdenticalContent() {
        val pipeline = LocalAiResearchPipeline(index = LightweightKnowledgeIndex())
        assertEquals(ResearchStatus.ACCEPTED, pipeline.ingest(candidate(), now).status)
        assertEquals(ResearchStatus.REJECTED, pipeline.ingest(candidate("duplicate"), now).status)
    }
    @Test fun repositoryPrunesExpiredRecords() {
        val repo = BoundedResearchKnowledgeRepository()
        val record = ResearchCurator().curate(candidate(), now).record!!
        assertTrue(repo.upsert(record))
        assertEquals(1, repo.prune(record.expiresAtEpochMillis))
        assertEquals(0, repo.size())
    }

    @Test fun pruningAlsoRemovesExpiredRecordsFromTheActiveIndex() {
        val index = LightweightKnowledgeIndex()
        val pipeline = LocalAiResearchPipeline(index = index)
        val decision = pipeline.ingest(candidate(), now)
        assertEquals(ResearchStatus.ACCEPTED, decision.status)
        assertEquals(1, index.size())
        assertEquals(1, pipeline.prune(decision.record!!.expiresAtEpochMillis))
        assertEquals(0, index.size())
    }
    @Test fun rejectsOversizedCandidates() {
        val large = candidate().copy(content = "x".repeat(ResearchPolicy().maxContentChars + 1))
        assertEquals(ResearchStatus.REJECTED, ResearchCurator().curate(large, now).status)
    }
}
