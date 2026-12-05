package ai.mungil.engine.legacy

import ai.mungil.engine.*

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AssetManagerTest {

    @Test
    fun rejectsNonPositiveBudget() {
        val error = runCatching { AssetManager(0) }.exceptionOrNull()
        assertTrue(error is IllegalArgumentException)
    }

    @Test
    fun rejectsBudgetBelowPinnedBaseline() {
        val error = runCatching { AssetManager(90_000) }.exceptionOrNull()
        assertTrue(error is IllegalArgumentException)
    }

    @Test
    fun generatedAssetRegistrationIsIdempotent() {
        val manager = AssetManager()
        manager.registerGeneratedAsset("test_asset", "Test Asset", bytes = 12_000)
        manager.registerGeneratedAsset("test_asset", "Test Asset", bytes = 12_000)

        val asset = manager.listAssets().single { it.id == "test_asset" }
        assertEquals(1, asset.refCount)
        assertTrue(asset.loaded)
    }

    @Test
    fun rejectsInvalidGeneratedAssetMetadata() {
        val manager = AssetManager()
        assertTrue(runCatching { manager.registerGeneratedAsset("../escape", "Bad") }.isFailure)
        assertTrue(runCatching { manager.registerGeneratedAsset("too_large", "Too Large", bytes = Int.MAX_VALUE) }.isFailure)
        assertTrue(runCatching { manager.registerGeneratedAsset("blank_name", "  ") }.isFailure)
    }

    @Test
    fun pinningUnknownAssetFailsAndValidPinningSucceeds() {
        val manager = AssetManager()
        assertFalse(manager.setPinned("missing", true))
        assertTrue(manager.setPinned("env_dawn_village", true))
    }

    @Test
    fun usedMemoryNeverExceedsConfiguredBudgetAfterRegistration() {
        val manager = AssetManager(512_000)
        repeat(12) { index ->
            manager.registerGeneratedAsset("generated_$index", "Generated $index", bytes = 80_000)
        }
        assertTrue(manager.getUsedBytes() <= manager.getStats().budgetBytes)
    }

    @Test
    fun unloadUnusedReleasesUnpinnedLevelAssets() {
        val manager = AssetManager()
        val unloaded = manager.unloadUnused()
        assertTrue(unloaded.contains("env_dawn_village"))
        assertFalse(manager.listAssets().single { it.id == "env_dawn_village" }.loaded)
    }
}
