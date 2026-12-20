package expo.modules.nativemediaengine

import android.content.Context
import android.net.Uri
import java.io.File
import java.io.FileInputStream
import java.io.IOException

/**
 * Schreibt eine bearbeitete Arbeitskopie zurück in die Originaldatei (content://-URI).
 *
 * Ablauf: Original in den App-Speicher sichern, Original überschreiben,
 * Ergebnis durch Rücklesen prüfen, Sicherung löschen. Schlägt ein Schritt nach dem Sichern
 * fehl, wird das Original aus der Sicherung wiederhergestellt.
 */
class SourceFileWriter(private val context: Context) {

  private val backupDir: File by lazy {
    File(context.cacheDir, "linguaflow_backup").apply { mkdirs() }
  }

  fun writeBack(sourceUriString: String, workingFile: File): Map<String, Any?> {
    val resolver = context.contentResolver
    val source = Uri.parse(sourceUriString)

    if (source.scheme != "content") {
      return failure("NOT_A_SOURCE")
    }
    if (!workingFile.exists() || workingFile.length() <= 0L) {
      return failure("WORKING_FILE_MISSING")
    }

    // 1. Original sichern (vor jedem Schreibzugriff)
    val backup = File(backupDir, "${System.currentTimeMillis()}_backup.bin")
    try {
      val input = resolver.openInputStream(source) ?: return failure("SOURCE_UNREADABLE")
      input.use { stream -> backup.outputStream().use { out -> stream.copyTo(out) } }
    } catch (_: Exception) {
      backup.delete()
      return failure("SOURCE_UNREADABLE")
    }

    // 2. Original überschreiben
    val expectedBytes = workingFile.length()
    try {
      openForTruncatingWrite(source).use { out ->
        FileInputStream(workingFile).use { input -> input.copyTo(out) }
        out.flush()
      }
    } catch (_: SecurityException) {
      // Schreibrecht fehlt: es wurde noch nichts verändert
      backup.delete()
      return failure("NO_WRITE_PERMISSION")
    } catch (_: Exception) {
      return restoreAndFail(source, backup, "WRITE_FAILED")
    }

    // 3. Ergebnis prüfen: Originalgröße muss der Arbeitskopie entsprechen
    val writtenBytes = try {
      resolver.openInputStream(source)?.use { stream ->
        var total = 0L
        val buffer = ByteArray(64 * 1024)
        while (true) {
          val read = stream.read(buffer)
          if (read < 0) break
          total += read
        }
        total
      } ?: -1L
    } catch (_: Exception) {
      -1L
    }

    if (writtenBytes != expectedBytes) {
      return restoreAndFail(source, backup, "VERIFY_FAILED")
    }

    // 4. Erfolg: Sicherung löschen
    backup.delete()
    return mapOf("ok" to true, "bytesWritten" to writtenBytes)
  }

  private fun openForTruncatingWrite(source: Uri): java.io.OutputStream {
    val resolver = context.contentResolver
    return try {
      resolver.openOutputStream(source, "wt")
    } catch (_: Exception) {
      resolver.openOutputStream(source, "rwt")
    } ?: throw IOException("Cannot open output stream")
  }

  private fun restoreAndFail(source: Uri, backup: File, code: String): Map<String, Any?> {
    var restored = false
    try {
      openForTruncatingWrite(source).use { out ->
        FileInputStream(backup).use { input -> input.copyTo(out) }
        out.flush()
      }
      restored = true
    } catch (_: Exception) {
      restored = false
    }
    if (restored) {
      backup.delete()
    }
    return mapOf(
      "ok" to false,
      "errorCode" to code,
      "restored" to restored,
      // Bleibt die Wiederherstellung aus, bleibt die Sicherung erhalten.
      "backupPath" to if (restored) null else backup.absolutePath
    )
  }

  private fun failure(code: String): Map<String, Any?> =
    mapOf("ok" to false, "errorCode" to code, "restored" to true, "backupPath" to null)
}
