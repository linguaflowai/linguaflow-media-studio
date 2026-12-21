package expo.modules.nativemediaengine

import android.content.Context
import android.media.MediaMetadataRetriever
import android.media.MediaScannerConnection
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.MimeTypeMap
import org.jaudiotagger.audio.AudioFileIO
import org.jaudiotagger.tag.FieldKey
import org.jaudiotagger.tag.images.ArtworkFactory
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest

class MetadataTagEditor(private val context: Context) {

  private val mediaDir: File by lazy {
    File(context.filesDir, "linguaflow_media").apply { mkdirs() }
  }

  private val coverCacheDir: File by lazy {
    File(context.cacheDir, "linguaflow_covers").apply { mkdirs() }
  }

  fun resolveReadableFile(uriString: String): File {
    val parsed = Uri.parse(uriString)
    if (parsed.scheme == "file" || parsed.scheme == null) {
      val path = parsed.path ?: uriString
      val file = File(path)
      if (file.exists() && file.canRead()) {
        return file
      }
    }

    val displayName = queryDisplayName(parsed) ?: "imported_${System.currentTimeMillis()}"
    val sanitized = displayName.replace(Regex("[\\\\/:*?\"<>|]"), "_")
    val targetFile = File(mediaDir, "${System.currentTimeMillis()}_$sanitized")

    context.contentResolver.openInputStream(parsed)?.use { input ->
      FileOutputStream(targetFile).use { output ->
        input.copyTo(output)
      }
    } ?: throw IllegalArgumentException("Cannot open input stream for URI: $uriString")

    return targetFile
  }

  private fun queryDisplayName(uri: Uri): String? {
    if (uri.scheme == "content") {
      context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) {
          val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          if (idx >= 0) return cursor.getString(idx)
        }
      }
    }
    return uri.lastPathSegment
  }

  private fun sha256Short(input: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
    return digest.take(8).joinToString("") { "%02x".format(it) }
  }

  private fun detectMimeType(file: File): String {
    val ext = file.extension.lowercase()
    return MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext)
      ?: when (ext) {
        "mp3" -> "audio/mpeg"
        "m4a", "aac" -> "audio/mp4"
        "flac" -> "audio/flac"
        "ogg", "opus" -> "audio/ogg"
        "wav" -> "audio/wav"
        "mp4", "m4v" -> "video/mp4"
        "mkv" -> "video/x-matroska"
        "webm" -> "video/webm"
        else -> "application/octet-stream"
      }
  }

  fun probeMedia(uriString: String): Map<String, Any?> {
    val file = resolveReadableFile(uriString)
    val mimeType = detectMimeType(file)
    val isVideo = mimeType.startsWith("video/") ||
      file.extension.lowercase() in setOf("mp4", "m4v", "mkv", "webm", "mov", "avi", "3gp")

    var durationMs = 0L
    var width: Int? = null
    var height: Int? = null
    var bitrate: Int? = null
    var sampleRate: Int? = null

    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(file.absolutePath)
      durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
      width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull()
      height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull()
      bitrate = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE)?.toIntOrNull()
      sampleRate = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_SAMPLERATE)?.toIntOrNull()
    } catch (_: Exception) {
    } finally {
      try {
        retriever.release()
      } catch (_: Exception) {
      }
    }

    var title = file.nameWithoutExtension
    var artist = ""
    var album = ""
    var albumArtist = ""
    var year = ""
    var trackNumber = ""
    var genre = ""
    var comment = ""
    var lyrics = ""
    var coverUri: String? = null

    try {
      val audioFile = AudioFileIO.read(file)
      val tag = audioFile.tag
      if (tag != null) {
        tag.getFirst(FieldKey.TITLE).takeIf { it.isNotBlank() }?.let { title = it }
        artist = tag.getFirst(FieldKey.ARTIST) ?: ""
        album = tag.getFirst(FieldKey.ALBUM) ?: ""
        albumArtist = tag.getFirst(FieldKey.ALBUM_ARTIST) ?: ""
        year = tag.getFirst(FieldKey.YEAR) ?: ""
        trackNumber = tag.getFirst(FieldKey.TRACK) ?: ""
        genre = tag.getFirst(FieldKey.GENRE) ?: ""
        comment = tag.getFirst(FieldKey.COMMENT) ?: ""
        lyrics = try {
          tag.getFirst(FieldKey.LYRICS) ?: ""
        } catch (_: Exception) {
          ""
        }

        val artwork = tag.firstArtwork
        if (artwork != null && artwork.binaryData != null && artwork.binaryData.isNotEmpty()) {
          val ext = if (artwork.mimeType?.contains("png", ignoreCase = true) == true) "png" else "jpg"
          val coverFile = File(coverCacheDir, "cover_${sha256Short(file.absolutePath)}.$ext")
          FileOutputStream(coverFile).use { it.write(artwork.binaryData) }
          coverUri = Uri.fromFile(coverFile).toString()
        }
      }
      if (bitrate == null || bitrate == 0) {
        bitrate = audioFile.audioHeader?.bitRateAsNumber?.toInt()?.times(1000)
      }
      if (sampleRate == null || sampleRate == 0) {
        sampleRate = audioFile.audioHeader?.sampleRateAsNumber
      }
      if (durationMs == 0L) {
        durationMs = (audioFile.audioHeader?.trackLength ?: 0) * 1000L
      }
    } catch (_: Exception) {
      val fallbackRetriever = MediaMetadataRetriever()
      try {
        fallbackRetriever.setDataSource(file.absolutePath)
        fallbackRetriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE)
          ?.takeIf { it.isNotBlank() }?.let { title = it }
        artist = fallbackRetriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST) ?: ""
        album = fallbackRetriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM) ?: ""
        albumArtist = fallbackRetriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUMARTIST) ?: ""
        year = fallbackRetriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_YEAR) ?: ""
        trackNumber = fallbackRetriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_CD_TRACK_NUMBER) ?: ""
        genre = fallbackRetriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_GENRE) ?: ""
      } catch (_: Exception) {
      } finally {
        try {
          fallbackRetriever.release()
        } catch (_: Exception) {
        }
      }
    }

    return mapOf(
      "uri" to Uri.fromFile(file).toString(),
      "fileName" to file.name,
      "mimeType" to mimeType,
      "kind" to if (isVideo) "video" else "audio",
      "durationMs" to durationMs,
      "sizeBytes" to file.length(),
      "width" to width,
      "height" to height,
      "bitrate" to bitrate,
      "sampleRate" to sampleRate,
      "coverUri" to coverUri,
      "tags" to mapOf(
        "title" to title,
        "artist" to artist,
        "album" to album,
        "albumArtist" to albumArtist,
        "year" to year,
        "trackNumber" to trackNumber,
        "genre" to genre,
        "comment" to comment,
        "lyrics" to lyrics
      )
    )
  }
  /**
   * Übernimmt Tags, Liedtext und Cover aus der Quelldatei in eine frisch exportierte Datei,
   * weil der Transformer-Export diese Daten nicht mitnimmt. Schlägt etwas fehl, bleibt der
   * Export gültig, es fehlen dann nur die Tags.
   */
  fun copyTagsAndCover(sourceFile: File, targetFile: File): Boolean {
    return try {
      val sourceTag = AudioFileIO.read(sourceFile).tag ?: return false
      val targetAudio = AudioFileIO.read(targetFile)
      val targetTag = targetAudio.tagOrCreateAndSetDefault

      val keys = listOf(
        FieldKey.TITLE,
        FieldKey.ARTIST,
        FieldKey.ALBUM,
        FieldKey.ALBUM_ARTIST,
        FieldKey.YEAR,
        FieldKey.TRACK,
        FieldKey.GENRE,
        FieldKey.COMMENT,
        FieldKey.LYRICS
      )
      for (key in keys) {
        try {
          val value = sourceTag.getFirst(key)
          if (!value.isNullOrBlank()) {
            targetTag.setField(key, value)
          }
        } catch (_: Exception) {
        }
      }

      var tempCover: File? = null
      try {
        val art = sourceTag.firstArtwork
        if (art != null) {
          val data = art.binaryData
          if (data != null && data.isNotEmpty()) {
            val ext = if (art.mimeType?.contains("png", ignoreCase = true) == true) "png" else "jpg"
            val temp = File(coverCacheDir, "export_cover_${System.currentTimeMillis()}.$ext")
            FileOutputStream(temp).use { it.write(data) }
            tempCover = temp
            val artwork = ArtworkFactory.createArtworkFromFile(temp)
            try {
              targetTag.deleteArtworkField()
            } catch (_: Exception) {
            }
            targetTag.setField(artwork)
          }
        }
      } catch (_: Exception) {
      }

      targetAudio.commit()
      tempCover?.delete()
      true
    } catch (_: Exception) {
      false
    }
  }

  fun writeMetadata(request: Map<String, Any?>): Map<String, Any?> {
    val uriString = request["uri"] as? String
      ?: throw IllegalArgumentException("Missing uri in MetadataWriteRequest")
    var targetFile = resolveReadableFile(uriString)

    val newFileNameRaw = (request["newFileName"] as? String)?.trim()
    if (!newFileNameRaw.isNullOrEmpty() && newFileNameRaw != targetFile.name) {
      val sanitizedBase = newFileNameRaw.replace(Regex("[\\\\/:*?\"<>|]"), "_")
      val ext = targetFile.extension
      val finalName = if (ext.isNotEmpty() && !sanitizedBase.endsWith(".$ext", ignoreCase = true)) {
        "$sanitizedBase.$ext"
      } else {
        sanitizedBase
      }
      val renamedFile = File(targetFile.parentFile, finalName)
      if (renamedFile.absolutePath != targetFile.absolutePath && targetFile.renameTo(renamedFile)) {
        targetFile = renamedFile
      }
    }

    @Suppress("UNCHECKED_CAST")
    val tagsMap = (request["tags"] as? Map<String, Any?>) ?: emptyMap()
    val title = (tagsMap["title"] as? String)?.trim().orEmpty()
    val artist = (tagsMap["artist"] as? String)?.trim().orEmpty()
    val album = (tagsMap["album"] as? String)?.trim().orEmpty()
    val albumArtist = (tagsMap["albumArtist"] as? String)?.trim().orEmpty()
    val year = (tagsMap["year"] as? String)?.trim().orEmpty()
    val trackNumber = (tagsMap["trackNumber"] as? String)?.trim().orEmpty()
    val genre = (tagsMap["genre"] as? String)?.trim().orEmpty()
    val comment = (tagsMap["comment"] as? String)?.trim().orEmpty()
    // Fehlt der Schlüssel "lyrics", bleibt ein vorhandener Liedtext in der Datei unverändert.
    val lyricsFromRequest: String? = if (tagsMap.containsKey("lyrics")) {
      (tagsMap["lyrics"] as? String)?.trim().orEmpty()
    } else {
      null
    }

    @Suppress("UNCHECKED_CAST")
    val coverMap = request["cover"] as? Map<String, Any?>
    var resultingCoverUri: String? = null

    val audioFile = AudioFileIO.read(targetFile)
    val tag = audioFile.tagOrCreateAndSetDefault

    fun applyField(key: FieldKey, value: String) {
      try {
        if (value.isEmpty()) {
          tag.deleteField(key)
        } else {
          tag.setField(key, value)
        }
      } catch (_: Exception) {
      }
    }

    applyField(FieldKey.TITLE, title)
    applyField(FieldKey.ARTIST, artist)
    applyField(FieldKey.ALBUM, album)
    applyField(FieldKey.ALBUM_ARTIST, albumArtist)
    applyField(FieldKey.YEAR, year)
    applyField(FieldKey.TRACK, trackNumber)
    applyField(FieldKey.GENRE, genre)
    applyField(FieldKey.COMMENT, comment)
    if (lyricsFromRequest != null) {
      applyField(FieldKey.LYRICS, lyricsFromRequest)
    }

    if (coverMap != null) {
      val removeExisting = coverMap["removeExisting"] as? Boolean ?: false
      val base64OrUri = (coverMap["base64OrUri"] as? String)?.trim().orEmpty()
      val coverMime = (coverMap["mimeType"] as? String) ?: "image/jpeg"

      if (removeExisting) {
        try {
          tag.deleteArtworkField()
        } catch (_: Exception) {
        }
        resultingCoverUri = null
      } else if (base64OrUri.isNotEmpty()) {
        val ext = if (coverMime.contains("png", ignoreCase = true)) "png" else "jpg"
        val tempCover = File(
          coverCacheDir,
          "cover_${sha256Short(targetFile.absolutePath)}_${System.currentTimeMillis()}.$ext"
        )

        if (base64OrUri.startsWith("file://") || base64OrUri.startsWith("content://") || base64OrUri.startsWith("/")) {
          val srcFile = resolveReadableFile(base64OrUri)
          srcFile.copyTo(tempCover, overwrite = true)
        } else {
          val pureBase64 = base64OrUri.substringAfter("base64,", base64OrUri)
          val bytes = Base64.decode(pureBase64, Base64.DEFAULT)
          FileOutputStream(tempCover).use { it.write(bytes) }
        }

        val artwork = ArtworkFactory.createArtworkFromFile(tempCover)
        try {
          tag.deleteArtworkField()
        } catch (_: Exception) {
        }
        tag.setField(artwork)
        resultingCoverUri = Uri.fromFile(tempCover).toString()
      }
    } else {
      val existingArt = tag.firstArtwork
      if (existingArt != null && existingArt.binaryData != null && existingArt.binaryData.isNotEmpty()) {
        val ext = if (existingArt.mimeType?.contains("png", ignoreCase = true) == true) "png" else "jpg"
        val cachedFile = File(coverCacheDir, "cover_${sha256Short(targetFile.absolutePath)}.$ext")
        FileOutputStream(cachedFile).use { it.write(existingArt.binaryData) }
        resultingCoverUri = Uri.fromFile(cachedFile).toString()
      }
    }

    val resultingLyrics: String = lyricsFromRequest ?: try {
      tag.getFirst(FieldKey.LYRICS) ?: ""
    } catch (_: Exception) {
      ""
    }

    audioFile.commit()

    MediaScannerConnection.scanFile(
      context,
      arrayOf(targetFile.absolutePath),
      null,
      null
    )

    return mapOf(
      "uri" to Uri.fromFile(targetFile).toString(),
      "fileName" to targetFile.name,
      "coverUri" to resultingCoverUri,
      "tags" to mapOf(
        "title" to title,
        "artist" to artist,
        "album" to album,
        "albumArtist" to albumArtist,
        "year" to year,
        "trackNumber" to trackNumber,
        "genre" to genre,
        "comment" to comment,
        "lyrics" to resultingLyrics
      )
    )
  }
}
