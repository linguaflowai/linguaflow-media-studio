package expo.modules.nativemediaengine

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.File
import java.nio.ByteOrder
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

class MediaEditorEngine(
  private val context: Context,
  private val tagEditor: MetadataTagEditor
) {

  private val exportDir: File by lazy {
    File(context.filesDir, "linguaflow_exports").apply { mkdirs() }
  }

  fun extractWaveformPeaks(uriString: String, sampleCount: Int): List<Double> {
    val count = sampleCount.coerceIn(16, 256)
    val file = tagEditor.resolveReadableFile(uriString)
    val extractor = MediaExtractor()
    var codec: MediaCodec? = null

    return try {
      extractor.setDataSource(file.absolutePath)
      var audioTrackIndex = -1
      var audioFormat: MediaFormat? = null

      for (i in 0 until extractor.trackCount) {
        val fmt = extractor.getTrackFormat(i)
        val mime = fmt.getString(MediaFormat.KEY_MIME).orEmpty()
        if (mime.startsWith("audio/")) {
          audioTrackIndex = i
          audioFormat = fmt
          break
        }
      }

      if (audioTrackIndex < 0 || audioFormat == null) {
        return List(count) { 0.12 }
      }

      extractor.selectTrack(audioTrackIndex)
      val durationUs = if (audioFormat.containsKey(MediaFormat.KEY_DURATION)) {
        audioFormat.getLong(MediaFormat.KEY_DURATION)
      } else {
        0L
      }

      val mime = audioFormat.getString(MediaFormat.KEY_MIME)!!
      codec = MediaCodec.createDecoderByType(mime).apply {
        configure(audioFormat, null, null, 0)
        start()
      }

      val buckets = DoubleArray(count)
      val bucketCounts = IntArray(count)
      val bufferInfo = MediaCodec.BufferInfo()
      var inputDone = false
      var outputDone = false
      var processedFrames = 0L
      val stepUs = if (durationUs > 0L) max(10_000L, durationUs / (count * 3L)) else 0L

      while (!outputDone) {
        if (!inputDone) {
          val inIdx = codec.dequeueInputBuffer(5_000L)
          if (inIdx >= 0) {
            val inBuf = codec.getInputBuffer(inIdx)!!
            val sampleSize = extractor.readSampleData(inBuf, 0)
            if (sampleSize < 0) {
              codec.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              val sampleTime = extractor.sampleTime
              codec.queueInputBuffer(inIdx, 0, sampleSize, sampleTime, 0)
              if (stepUs > 0L) {
                val nextTarget = sampleTime + stepUs
                if (nextTarget < durationUs) {
                  extractor.seekTo(nextTarget, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
                } else {
                  extractor.advance()
                }
              } else {
                extractor.advance()
              }
            }
          }
        }

        val outIdx = codec.dequeueOutputBuffer(bufferInfo, 5_000L)
        if (outIdx >= 0) {
          val outBuf = codec.getOutputBuffer(outIdx)
          if (outBuf != null && bufferInfo.size > 0) {
            outBuf.position(bufferInfo.offset)
            outBuf.limit(bufferInfo.offset + bufferInfo.size)
            val shortBuf = outBuf.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
            var sumSq = 0.0
            var n = 0
            while (shortBuf.hasRemaining()) {
              val s = shortBuf.get().toDouble() / 32768.0
              sumSq += s * s
              n++
            }
            if (n > 0) {
              val rms = sqrt(sumSq / n)
              val bucketIdx = if (durationUs > 0L) {
                ((bufferInfo.presentationTimeUs.toDouble() / durationUs.toDouble()) * count)
                  .toInt()
                  .coerceIn(0, count - 1)
              } else {
                (processedFrames % count).toInt()
              }
              buckets[bucketIdx] = max(buckets[bucketIdx], rms)
              bucketCounts[bucketIdx]++
              processedFrames++
            }
          }
          codec.releaseOutputBuffer(outIdx, false)
          if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
            outputDone = true
          }
        } else if (outIdx == MediaCodec.INFO_TRY_AGAIN_LATER && inputDone) {
          outputDone = true
        }
      }

      val maxPeak = buckets.maxOrNull()?.takeIf { it > 0.001 } ?: 1.0
      List(count) { idx ->
        val normalized = (buckets[idx] / maxPeak).coerceIn(0.06, 1.0)
        kotlin.math.round(normalized * 1000.0) / 1000.0
      }
    } catch (_: Exception) {
      List(count) { idx ->
        val fallback = 0.25 + 0.55 * abs(kotlin.math.sin(idx * 0.4))
        kotlin.math.round(fallback * 1000.0) / 1000.0
      }
    } finally {
      try {
        codec?.stop()
        codec?.release()
      } catch (_: Exception) {
      }
      try {
        extractor.release()
      } catch (_: Exception) {
      }
    }
  }
  @OptIn(UnstableApi::class)
  suspend fun trimAndExport(request: Map<String, Any?>): Map<String, Any?> {
    val sourceUri = request["sourceUri"] as? String
      ?: throw IllegalArgumentException("Missing sourceUri")
    val kind = (request["kind"] as? String) ?: "audio"
    val startMs = ((request["startMs"] as? Number)?.toLong() ?: 0L).coerceAtLeast(0L)
    val endMs = ((request["endMs"] as? Number)?.toLong() ?: 0L).coerceAtLeast(startMs + 100L)
    val rawOutName = (request["outputFileName"] as? String)?.trim().orEmpty()
    val outputFormat = (request["outputFormat"] as? String)?.lowercase() ?: "auto"
    val audioTrackMode = (request["audioTrackMode"] as? String)?.lowercase() ?: "keep"
    val replacementAudioUri = request["replacementAudioUri"] as? String
    val extractAudioOnly = request["extractAudioOnly"] as? Boolean ?: false

    val sourceFile = tagEditor.resolveReadableFile(sourceUri)
    val isOutputAudio = kind == "audio" || extractAudioOnly || outputFormat in setOf("m4a", "mp3")

    val ext = when {
      isOutputAudio && outputFormat == "mp3" -> "m4a" // Media3 muxes AAC in MP4/M4A container reliably
      isOutputAudio -> "m4a"
      else -> "mp4"
    }

    val cleanBase = rawOutName
      .replace(Regex("[\\\\/:*?\"<>|]"), "_")
      .replace(Regex("\\.[^.]+$"), "")
      .ifBlank { "${sourceFile.nameWithoutExtension}_cut_${System.currentTimeMillis()}" }

    val targetFile = File(exportDir, "$cleanBase.$ext")
    if (targetFile.exists()) {
      targetFile.delete()
    }

    val clippingConfig = MediaItem.ClippingConfiguration.Builder()
      .setStartPositionMs(startMs)
      .setEndPositionMs(endMs)
      .build()

    val baseMediaItem = MediaItem.Builder()
      .setUri(Uri.fromFile(sourceFile))
      .setClippingConfiguration(clippingConfig)
      .build()

    val removeAudio = !isOutputAudio && audioTrackMode == "mute"
    val replaceAudio = !isOutputAudio && audioTrackMode == "replace" && !replacementAudioUri.isNullOrBlank()

    val mainEditedItem = EditedMediaItem.Builder(baseMediaItem)
      .setRemoveVideo(isOutputAudio)
      .setRemoveAudio(removeAudio || replaceAudio)
      .build()

    val composition: Composition? = if (replaceAudio) {
      val replacementFile = tagEditor.resolveReadableFile(replacementAudioUri!!)
      val replacementClip = MediaItem.ClippingConfiguration.Builder()
        .setStartPositionMs(0L)
        .setEndPositionMs(endMs - startMs)
        .build()
      val replacementMedia = MediaItem.Builder()
        .setUri(Uri.fromFile(replacementFile))
        .setClippingConfiguration(replacementClip)
        .build()
      val replacementEdited = EditedMediaItem.Builder(replacementMedia)
        .setRemoveVideo(true)
        .setRemoveAudio(false)
        .build()

      val videoSeq = EditedMediaItemSequence(listOf(mainEditedItem))
      val audioSeq = EditedMediaItemSequence(listOf(replacementEdited))
      Composition.Builder(listOf(videoSeq, audioSeq)).build()
    } else {
      null
    }

    val mainHandler = Handler(Looper.getMainLooper())

    suspendCancellableCoroutine<ExportResult> { continuation ->
      mainHandler.post {
        try {
          val transformerBuilder = Transformer.Builder(context)
          if (isOutputAudio) {
            transformerBuilder.setAudioMimeType(MimeTypes.AUDIO_AAC)
          } else {
            transformerBuilder.setVideoMimeType(MimeTypes.VIDEO_H264)
            if (!removeAudio) {
              transformerBuilder.setAudioMimeType(MimeTypes.AUDIO_AAC)
            }
          }

          val transformer = transformerBuilder
            .addListener(object : Transformer.Listener {
              override fun onCompleted(comp: Composition, exportResult: ExportResult) {
                if (continuation.isActive) {
                  continuation.resume(exportResult)
                }
              }

              override fun onError(
                comp: Composition,
                exportResult: ExportResult,
                exportException: ExportException
              ) {
                if (continuation.isActive) {
                  continuation.resumeWithException(exportException)
                }
              }
            })
            .build()

          continuation.invokeOnCancellation {
            mainHandler.post {
              try {
                transformer.cancel()
              } catch (_: Exception) {
              }
            }
          }

          if (composition != null) {
            transformer.start(composition, targetFile.absolutePath)
          } else {
            transformer.start(mainEditedItem, targetFile.absolutePath)
          }
        } catch (t: Throwable) {
          if (continuation.isActive) {
            continuation.resumeWithException(t)
          }
        }
      }
    }

    var finalDurationMs = max(0L, endMs - startMs)
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(targetFile.absolutePath)
      val probedDuration = retriever
        .extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
        ?.toLongOrNull()
      if (probedDuration != null && probedDuration > 0L) {
        finalDurationMs = min(probedDuration, finalDurationMs + 500L)
      }
    } catch (_: Exception) {
    } finally {
      try {
        retriever.release()
      } catch (_: Exception) {
      }
    }

    // Tags, Liedtext und Cover aus der Quelldatei übernehmen (nur bei Audio-Ausgabe)
    if (isOutputAudio) {
      tagEditor.copyTagsAndCover(sourceFile, targetFile)
    }

    MediaScannerConnection.scanFile(
      context,
      arrayOf(targetFile.absolutePath),
      null,
      null
    )

    val outMime = if (isOutputAudio) "audio/mp4" else "video/mp4"
    return mapOf(
      "outputUri" to Uri.fromFile(targetFile).toString(),
      "fileName" to targetFile.name,
      "mimeType" to outMime,
      "kind" to if (isOutputAudio) "audio" else "video",
      "durationMs" to finalDurationMs,
      "sizeBytes" to targetFile.length()
    )
  }
}
