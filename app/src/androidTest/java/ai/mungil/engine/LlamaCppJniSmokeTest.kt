package ai.mungil.engine

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class LlamaCppJniSmokeTest {
    @Test
    fun pinnedCpuLibraryLoadsAndReleasesNativeSession() {
        assertTrue("Pinned llama.cpp JNI library must load for supported ABI.", LlamaCppNative.isAvailable)
        assertTrue("Pinned llama.cpp version must be exposed.", LlamaCppNative.nativeVersion().isNotBlank())
        val handle = LlamaCppNative.nativeCreate()
        assertNotEquals("Native session handle must be non-zero.", 0L, handle)
        LlamaCppNative.nativeClose(handle)
    }
}
