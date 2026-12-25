package ai.mungil.engine

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class StorageRepositoryApprovedLocalAiMemoryTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private lateinit var storage: StorageRepository

    @Before
    fun setUp() {
        storage = StorageRepository(context)
        storage.clearApprovedLocalAiPatterns()
    }

    @After
    fun tearDown() {
        storage.clearApprovedLocalAiPatterns()
    }

    @Test
    fun persistsOnlyExplicitlyApprovedMetadataAcrossRepositoryInstances() {
        val pattern = validPattern(1)
        assertTrue(storage.saveApprovedLocalAiPattern(pattern, explicitUserApproval = true))

        val restored = StorageRepository(context).loadApprovedLocalAiPatterns()
        assertEquals(listOf(pattern), restored)

        val record = storage.toKnowledgeRecord(restored.single())
        assertEquals("user-approved-local-learning", record.source)
        assertEquals("approved-game-design", record.domain)
        assertTrue(record.body.contains(pattern.patternFingerprintSha256))
        assertFalse(record.body.contains("raw prompt"))
        assertFalse(record.body.contains("model response"))
    }

    @Test
    fun rejectsSaveWithoutExplicitApprovalOrWithUnapprovedRecord() {
        val pattern = validPattern(2)
        assertFalse(runCatching {
            storage.saveApprovedLocalAiPattern(pattern, explicitUserApproval = false)
        }.isSuccess)
        assertFalse(runCatching {
            storage.saveApprovedLocalAiPattern(pattern.copy(userApproved = false), explicitUserApproval = true)
        }.isSuccess)
        assertTrue(storage.loadApprovedLocalAiPatterns().isEmpty())
    }

    @Test
    fun rejectsMalformedFingerprintAndUnsafeMetadata() {
        val pattern = validPattern(3)
        assertFalse(runCatching {
            storage.saveApprovedLocalAiPattern(
                pattern.copy(patternFingerprintSha256 = "not-a-sha256"),
                explicitUserApproval = true
            )
        }.isSuccess)
        assertFalse(runCatching {
            storage.saveApprovedLocalAiPattern(
                pattern.copy(tags = listOf("../unsafe/path")),
                explicitUserApproval = true
            )
        }.isSuccess)
        assertTrue(storage.loadApprovedLocalAiPatterns().isEmpty())
    }

    @Test
    fun deduplicatesByFingerprintAndRetainsOnlyTheNewestBoundedEntries() {
        for (index in 0 until 50) {
            assertTrue(storage.saveApprovedLocalAiPattern(validPattern(index + 10), explicitUserApproval = true))
        }
        assertFalse(storage.saveApprovedLocalAiPattern(validPattern(59), explicitUserApproval = true))

        val restored = storage.loadApprovedLocalAiPatterns()
        assertEquals(StorageRepository.MAX_APPROVED_LOCAL_AI_PATTERNS, restored.size)
        assertEquals(validPattern(12).patternFingerprintSha256, restored.first().patternFingerprintSha256)
        assertEquals(validPattern(59).patternFingerprintSha256, restored.last().patternFingerprintSha256)
    }

    @Test
    fun clearRemovesOnlyApprovedLocalAiMemory() {
        storage.saveApprovedLocalAiPattern(validPattern(60), explicitUserApproval = true)
        storage.clearApprovedLocalAiPatterns()
        assertTrue(storage.loadApprovedLocalAiPatterns().isEmpty())
    }

    private fun validPattern(index: Int): StorageRepository.ApprovedLocalAiPattern {
        val digest = index.toString(16).padStart(64, '0')
        return StorageRepository.ApprovedLocalAiPattern(
            schemaVersion = 1,
            id = "approved-" + digest.take(24),
            domain = "approved-game-design",
            title = "User-approved game design pattern",
            summary = "genre=puzzle; platform=android; perspective=isometric; visual=watercolor",
            tags = listOf("puzzle", "android", "isometric", "watercolor"),
            patternFingerprintSha256 = digest,
            sourceTaskId = "tier0-design-axes:" + digest,
            validatorVersion = "HybridGamePlanner-GameSpec-v2",
            userApproved = true,
            approvedAtEpochMs = System.currentTimeMillis()
        )
    }
}
