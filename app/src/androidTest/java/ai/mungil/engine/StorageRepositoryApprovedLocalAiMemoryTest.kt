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
    fun rejectsDesignAxisMutationWhenFingerprintNoLongerMatches() {
        val pattern = validPattern(4)
        assertFalse(runCatching {
            storage.saveApprovedLocalAiPattern(
                pattern.copy(genre = "different-genre"),
                explicitUserApproval = true
            )
        }.isSuccess)
        assertTrue(storage.loadApprovedLocalAiPatterns().isEmpty())
    }

    @Test
    fun rejectsPersistedDesignAxisTamperingDuringLoad() {
        val pattern = validPattern(5)
        assertTrue(storage.saveApprovedLocalAiPattern(pattern, explicitUserApproval = true))
        val preferences = context.getSharedPreferences("mungil_v7_prefs", Context.MODE_PRIVATE)
        val raw = requireNotNull(preferences.getString("mungil_v7_approved_local_ai_patterns", null))
        val tampered = raw.replace("\"genre\":\"" + pattern.genre + "\"", "\"genre\":\"tampered-genre\"")
        assertTrue(tampered != raw)
        preferences.edit().putString("mungil_v7_approved_local_ai_patterns", tampered).commit()
        assertTrue(storage.loadApprovedLocalAiPatterns().isEmpty())
    }

    @Test
    fun clearRemovesOnlyApprovedLocalAiMemory() {
        storage.saveApprovedLocalAiPattern(validPattern(60), explicitUserApproval = true)
        storage.clearApprovedLocalAiPatterns()
        assertTrue(storage.loadApprovedLocalAiPatterns().isEmpty())
    }

    private fun validPattern(index: Int): StorageRepository.ApprovedLocalAiPattern {
        val axes = listOf("puzzle-$index", "android", "isometric", "watercolor", "ambient", "balanced")
        val canonical = buildString {
            append("MUNGIL_APPROVED_DESIGN_AXES_V1\n")
            axes.forEach { value -> append(value.length).append(':').append(value).append('\n') }
        }
        val digest = java.security.MessageDigest.getInstance("SHA-256")
            .digest(canonical.toByteArray(Charsets.UTF_8))
            .joinToString("") { byte -> "%02x".format(byte.toInt() and 0xff) }
        return StorageRepository.ApprovedLocalAiPattern(
            schemaVersion = 2,
            id = "approved-" + digest.take(24),
            domain = "approved-game-design",
            title = "User-approved game design pattern",
            summary = "genre=puzzle; platform=android; perspective=isometric; visual=watercolor",
            tags = listOf("puzzle", "android", "isometric", "watercolor"),
            genre = axes[0],
            platform = axes[1],
            perspective = axes[2],
            visualStyle = axes[3],
            audioStyle = axes[4],
            performanceTier = axes[5],
            patternFingerprintSha256 = digest,
            sourceTaskId = "tier0-design-axes:" + digest,
            validatorVersion = "HybridGamePlanner-GameSpec-v2",
            userApproved = true,
            approvedAtEpochMs = System.currentTimeMillis()
        )
    }
}
