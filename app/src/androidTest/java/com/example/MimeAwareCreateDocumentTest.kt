package com.example

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MimeAwareCreateDocumentTest {
    private val contract = MimeAwareCreateDocument()
    private val context = ApplicationProvider.getApplicationContext<Context>()

    @Test
    fun createIntentUsesRequestedMimeTypeAndFileName() {
        val intent = contract.createIntent(
            context,
            ExportDocumentRequest("scene.glb", "model/gltf-binary")
        )

        assertEquals(Intent.ACTION_CREATE_DOCUMENT, intent.action)
        assertEquals(Intent.CATEGORY_OPENABLE, intent.categories?.single())
        assertEquals("model/gltf-binary", intent.type)
        assertEquals("scene.glb", intent.getStringExtra(Intent.EXTRA_TITLE))
    }

    @Test
    fun createIntentFallsBackForInvalidMimeTypeAndBlankName() {
        val intent = contract.createIntent(
            context,
            ExportDocumentRequest("  ", "not-a-mime-type")
        )

        assertEquals("application/octet-stream", intent.type)
        assertEquals("mungil-export.bin", intent.getStringExtra(Intent.EXTRA_TITLE))
    }

    @Test
    fun parseResultReturnsUriOnlyForSuccessfulSelection() {
        val uri = Uri.parse("content://com.example.provider/document/1")
        assertEquals(uri, contract.parseResult(Activity.RESULT_OK, Intent().setData(uri)))
        assertNull(contract.parseResult(Activity.RESULT_CANCELED, Intent().setData(uri)))
        assertNull(contract.parseResult(Activity.RESULT_OK, null))
    }
}
