package com.example

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.result.contract.ActivityResultContract

/** CreateDocument contract that carries the MIME type with each export request. */
internal data class ExportDocumentRequest(
    val fileName: String,
    val mimeType: String
)

internal class MimeAwareCreateDocument : ActivityResultContract<ExportDocumentRequest, Uri?>() {
    override fun createIntent(context: Context, input: ExportDocumentRequest): Intent =
        Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = input.mimeType
                .substringBefore(';')
                .trim()
                .takeIf(MIME_TYPE_PATTERN::matches)
                ?: DEFAULT_MIME_TYPE
            putExtra(Intent.EXTRA_TITLE, input.fileName.ifBlank { DEFAULT_FILE_NAME })
        }

    override fun parseResult(resultCode: Int, intent: Intent?): Uri? =
        if (resultCode == Activity.RESULT_OK) intent?.data else null

    private companion object {
        const val DEFAULT_MIME_TYPE = "application/octet-stream"
        const val DEFAULT_FILE_NAME = "mungil-export.bin"
        val MIME_TYPE_PATTERN = Regex("[a-zA-Z0-9!#$&^_.+-]+/[a-zA-Z0-9!#$&^_.+-]+")
    }
}
