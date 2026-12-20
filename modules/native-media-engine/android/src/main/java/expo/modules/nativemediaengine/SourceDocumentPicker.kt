package expo.modules.nativemediaengine

import android.app.Activity
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import expo.modules.kotlin.Promise

/**
 * Öffnet den Systemdialog ACTION_OPEN_DOCUMENT und sichert dauerhaft die Rechte auf die
 * gewählten Originaldateien (Lesen immer, Schreiben wenn der Anbieter es erlaubt).
 * Die Dateien werden hier nicht kopiert.
 */
class SourceDocumentPicker(private val contextProvider: () -> Context?) {

  companion object {
    const val REQUEST_CODE = 48211
  }

  private var pendingPromise: Promise? = null

  fun launch(activity: Activity?, multiple: Boolean, promise: Promise) {
    if (activity == null) {
      promise.reject("E_NO_ACTIVITY", "Keine aktive Activity für den Dateiauswahl-Dialog.", null)
      return
    }
    if (pendingPromise != null) {
      promise.reject("E_PICKER_BUSY", "Die Dateiauswahl läuft bereits.", null)
      return
    }

    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "*/*"
      putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("audio/*", "video/*"))
      putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
      addFlags(
        Intent.FLAG_GRANT_READ_URI_PERMISSION or
          Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
          Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
      )
    }

    pendingPromise = promise
    try {
      activity.startActivityForResult(intent, REQUEST_CODE)
    } catch (e: Exception) {
      pendingPromise = null
      promise.reject("E_PICKER_START", e.message ?: "Dateiauswahl konnte nicht gestartet werden.", e)
    }
  }

  fun handleResult(requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQUEST_CODE) return
    val promise = pendingPromise ?: return
    pendingPromise = null

    val ctx = contextProvider()
    if (ctx == null || resultCode != Activity.RESULT_OK || data == null) {
      promise.resolve(emptyList<Map<String, Any?>>())
      return
    }

    val uris = mutableListOf<Uri>()
    data.clipData?.let { clip ->
      for (i in 0 until clip.itemCount) {
        clip.getItemAt(i)?.uri?.let { uris.add(it) }
      }
    }
    if (uris.isEmpty()) {
      data.data?.let { uris.add(it) }
    }

    val results = mutableListOf<Map<String, Any?>>()
    for (uri in uris) {
      try {
        results.add(describe(ctx, uri))
      } catch (_: Exception) {
        // Nicht lesbaren Eintrag überspringen
      }
    }
    promise.resolve(results)
  }

  private fun describe(ctx: Context, uri: Uri): Map<String, Any?> {
    val resolver: ContentResolver = ctx.contentResolver
    val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION

    var writePermission = false
    try {
      resolver.takePersistableUriPermission(uri, flags)
      writePermission = true
    } catch (_: SecurityException) {
      try {
        resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
      } catch (_: SecurityException) {
        // Dauerhafte Rechte nicht möglich, die Datei bleibt für diese Sitzung lesbar
      }
    }

    var fileName: String? = null
    var sizeBytes = 0L
    resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)
      ?.use { cursor ->
        if (cursor.moveToFirst()) {
          val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          if (nameIdx >= 0) fileName = cursor.getString(nameIdx)
          val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
          if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) sizeBytes = cursor.getLong(sizeIdx)
        }
      }

    var supportsWrite = false
    try {
      resolver.query(uri, arrayOf(DocumentsContract.Document.COLUMN_FLAGS), null, null, null)
        ?.use { cursor ->
          if (cursor.moveToFirst()) {
            val docFlags = cursor.getInt(0)
            supportsWrite = (docFlags and DocumentsContract.Document.FLAG_SUPPORTS_WRITE) != 0
          }
        }
    } catch (_: Exception) {
      supportsWrite = false
    }

    return mapOf(
      "uri" to uri.toString(),
      "fileName" to (fileName ?: (uri.lastPathSegment ?: "imported")),
      "mimeType" to (resolver.getType(uri) ?: ""),
      "sizeBytes" to sizeBytes,
      "canWrite" to (writePermission && supportsWrite)
    )
  }
}
