package ai.mungil.engine

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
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
        val licenseText = InstrumentationRegistry.getInstrumentation().targetContext.assets
            .open("licenses/llama.cpp-MIT.txt").bufferedReader().use { it.readText() }
        assertTrue("The bundled native engine license must be present in the APK.", licenseText.contains("MIT License"))
        val handle = LlamaCppNative.nativeCreate()
        assertNotEquals("Native session handle must be non-zero.", 0L, handle)
        var secondSessionRejected = false
        try {
            LlamaCppNative.nativeCreate()
        } catch (_: IllegalStateException) {
            secondSessionRejected = true
        }
        assertTrue("Only one model session may be resident.", secondSessionRejected)
        LlamaCppNative.nativeClose(handle)

        val replacement = LlamaCppNative.nativeCreate()
        assertNotEquals("A released session must permit a new model session.", 0L, replacement)
        LlamaCppNative.nativeClose(replacement)
    }
}
