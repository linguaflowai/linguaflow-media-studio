package expo.modules.nativemediaengine

import android.app.Activity
import android.content.ContentResolver
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import expo.modules.kotlin.Promise

/**
 * Öffnet den Systemdialog ACTION_OPEN_DOCUMENT.
 *
 * Es werden keine dauerhaften Rechte gesichert. Zwei Modi:
 * - Import: Audio- und Videodateien wählen (nur Leserecht, die Datei wird sofort kopiert).
 * - Schreiben: eine bestimmte Originaldatei wählen und nur für diesen Vorgang das
 *   Schreibrecht erhalten (der Dialog öffnet am Ort der Datei, soweit das System es erlaubt).
 */
class SourceDocumentPicker(private val contextProvider: () -> Context?) {

  companion object {
    const val REQUEST_CODE = 48211
    const val WRITE_REQUEST_CODE = 48212
  }

  private var pendingPromise: Promise? = null
  private var pendingWritePromise: Promise? = null
  private var pendingWriteMediaUri: Uri? = null

  fun launch(
    activity: Activity?,
    multiple: Boolean,
    forWrite: Boolean,
    initialUri: String?,
    promise: Promise
  ) {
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
      putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple && !forWrite)
      if (forWrite) {
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        if (!initialUri.isNullOrEmpty() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          try {
            putExtra("android.provider.extra.INITIAL_URI", Uri.parse(initialUri))
          } catch (_: Exception) {
            // Hinweis ist optional
          }
        }
      }
    }

    pendingPromise = promise
    try {
      activity.startActivityForResult(intent, REQUEST_CODE)
    } catch (e: Exception) {
      pendingPromise = null
      promise.reject("E_PICKER_START", e.message ?: "Dateiauswahl konnte nicht gestartet werden.", e)
    }
  }

  /**
   * Fragt per Android-Systemdialog (ab Android 11), ob die App die Datei ändern darf.
   * Es bleibt kein Recht gespeichert. Ergebnis-Status: "granted", "denied" oder "unsupported".
   */
  fun requestWriteAccess(activity: Activity?, sourceUriString: String, promise: Promise) {
    val ctx = contextProvider()
    if (activity == null || ctx == null) {
      promise.resolve(writeResult("unsupported", null))
      return
    }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || pendingWritePromise != null) {
      promise.resolve(writeResult("unsupported", null))
      return
    }

    val mediaUri = try {
      toMediaStoreUri(ctx, Uri.parse(sourceUriString))
    } catch (_: Exception) {
      null
    }
    if (mediaUri == null) {
      promise.resolve(writeResult("unsupported", null))
      return
    }

    try {
      val pendingIntent = MediaStore.createWriteRequest(ctx.contentResolver, listOf(mediaUri))
      pendingWritePromise = promise
      pendingWriteMediaUri = mediaUri
      activity.startIntentSenderForResult(
        pendingIntent.intentSender,
        WRITE_REQUEST_CODE,
        null,
        0,
        0,
        0
      )
    } catch (_: Exception) {
      pendingWritePromise = null
      pendingWriteMediaUri = null
      promise.resolve(writeResult("unsupported", null))
    }
  }

  private fun toMediaStoreUri(ctx: Context, source: Uri): Uri? {
    if (source.authority == "media") return source

    if (source.authority == "com.android.providers.media.documents") {
      val docId = DocumentsContract.getDocumentId(source)
      val parts = docId.split(":")
      if (parts.size != 2) return null
      val id = parts[1].toLongOrNull() ?: return null
      val base = when (parts[0]) {
        "audio" -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
        "video" -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
        else -> return null
      }
      return ContentUris.withAppendedId(base, id)
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      return MediaStore.getMediaUri(ctx, source)
    }
    return null
  }

  private fun writeResult(status: String, mediaUri: Uri?): Map<String, Any?> {
    var fileName = ""
    var sizeBytes = -1L
    val ctx = contextProvider()
    if (status == "granted" && mediaUri != null && ctx != null) {
      try {
        ctx.contentResolver
          .query(mediaUri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)
          ?.use { cursor ->
            if (cursor.moveToFirst()) {
              val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
              if (nameIdx >= 0) fileName = cursor.getString(nameIdx) ?: ""
              val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
              if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) sizeBytes = cursor.getLong(sizeIdx)
            }
          }
      } catch (_: Exception) {
        // Name und Größe sind nur für die Kontrolle gedacht
      }
    }
    return mapOf(
      "status" to status,
      "uri" to (mediaUri?.toString() ?: ""),
      "fileName" to fileName,
      "sizeBytes" to sizeBytes
    )
  }

  fun handleResult(requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode == WRITE_REQUEST_CODE) {
      val writePromise = pendingWritePromise ?: return
      val mediaUri = pendingWriteMediaUri
      pendingWritePromise = null
      pendingWriteMediaUri = null
      if (resultCode == Activity.RESULT_OK && mediaUri != null) {
        writePromise.resolve(writeResult("granted", mediaUri))
      } else {
        writePromise.resolve(writeResult("denied", null))
      }
      return
    }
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

    return mapOf(
      "uri" to uri.toString(),
      "fileName" to (fileName ?: (uri.lastPathSegment ?: "imported")),
      "mimeType" to (resolver.getType(uri) ?: ""),
      "sizeBytes" to sizeBytes
    )
  }
}
