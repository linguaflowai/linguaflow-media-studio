package expo.modules.nativemediaengine

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.ChannelMixingAudioProcessor
import androidx.media3.common.audio.ChannelMixingMatrix
import androidx.media3.common.audio.SonicAudioProcessor
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.AudioEncoderSettings
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Erzeugt aus einer Audiodatei eine kleine Kopie für die KI-Analyse:
 * Mono, 16 kHz, AAC mit niedriger Bitrate, als ADTS-Datei (.aac).
 * Das Original bleibt unverändert.
 */
class AudioCompressor(
  private val context: Context,
  private val tagEditor: MetadataTagEditor
) {

  companion object {
    private const val TARGET_SAMPLE_RATE_HZ = 16_000
    private const val TARGET_BITRATE_BPS = 32_000
    private const val MAX_SUPPORTED_INPUT_CHANNELS = 8
    private val ADTS_SAMPLE_RATES = intArrayOf(
      96000, 88200, 64000, 48000, 44100, 32000,
      24000, 22050, 16000, 12000, 11025, 8000, 7350
    )
  }

  private val workDir: File by lazy {
    File(context.cacheDir, "lyrics_ai").apply { mkdirs() }
  }

  @OptIn(UnstableApi::class)
  suspend fun compressForAi(
    sourceUri: String,
    bitrateBps: Int = TARGET_BITRATE_BPS
  ): Map<String, Any?> {
    val sourceFile = tagEditor.resolveReadableFile(sourceUri)
    val stamp = System.currentTimeMillis()

    // Alte Arbeitsdateien aufräumen, damit der Cache nicht wächst.
    workDir.listFiles()?.forEach { if (it.lastModified() < stamp - 60 * 60 * 1000L) it.delete() }

    val m4aFile = File(workDir, "ai_$stamp.m4a")
    val aacFile = File(workDir, "ai_$stamp.aac")
    m4aFile.delete()
    aacFile.delete()

    val mixer = ChannelMixingAudioProcessor()
    for (channels in 1..MAX_SUPPORTED_INPUT_CHANNELS) {
      // Gleichgewichtete Mischung aller Eingangskanäle auf einen Ausgangskanal.
      val coefficients = FloatArray(channels) { 1f / channels }
      mixer.putChannelMixingMatrix(ChannelMixingMatrix(channels, 1, coefficients))
    }
    val resampler = SonicAudioProcessor().apply {
      setOutputSampleRateHz(TARGET_SAMPLE_RATE_HZ)
    }
    val audioProcessors: List<AudioProcessor> = listOf(mixer, resampler)

    val mediaItem = MediaItem.fromUri(Uri.fromFile(sourceFile))
    val editedItem = EditedMediaItem.Builder(mediaItem)
      .setRemoveVideo(true)
      .setEffects(Effects(audioProcessors, emptyList()))
      .build()

    val encoderFactory = DefaultEncoderFactory.Builder(context)
      .setRequestedAudioEncoderSettings(
        AudioEncoderSettings.Builder().setBitrate(bitrateBps).build()
      )
      .build()

    val mainHandler = Handler(Looper.getMainLooper())

    try {
      suspendCancellableCoroutine<ExportResult> { continuation ->
        mainHandler.post {
          try {
            val transformer = Transformer.Builder(context)
              .setAudioMimeType(MimeTypes.AUDIO_AAC)
              .setEncoderFactory(encoderFactory)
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

            transformer.start(editedItem, m4aFile.absolutePath)
          } catch (t: Throwable) {
            if (continuation.isActive) {
              continuation.resumeWithException(t)
            }
          }
        }
      }

      m4aToAdts(m4aFile, aacFile)
    } finally {
      m4aFile.delete()
    }

    var durationMs = 0L
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(sourceFile.absolutePath)
      durationMs = retriever
        .extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
        ?.toLongOrNull() ?: 0L
    } catch (_: Exception) {
    } finally {
      try {
        retriever.release()
      } catch (_: Exception) {
      }
    }

    return mapOf(
      "outputUri" to Uri.fromFile(aacFile).toString(),
      "mimeType" to "audio/aac",
      "sizeBytes" to aacFile.length(),
      "durationMs" to durationMs
    )
  }

  /** Verpackt die rohen AAC-Frames der M4A-Datei als ADTS-Stream (.aac). */
  private fun m4aToAdts(input: File, output: File) {
    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(input.absolutePath)
      var trackIndex = -1
      var format: MediaFormat? = null
      for (i in 0 until extractor.trackCount) {
        val fmt = extractor.getTrackFormat(i)
        if (fmt.getString(MediaFormat.KEY_MIME) == MimeTypes.AUDIO_AAC) {
          trackIndex = i
          format = fmt
          break
        }
      }
      if (trackIndex < 0 || format == null) {
        throw IllegalStateException("Keine AAC-Spur in der komprimierten Datei gefunden")
      }
      extractor.selectTrack(trackIndex)

      val sampleRate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
      val channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
      val rateIndex = ADTS_SAMPLE_RATES.indexOf(sampleRate)
      if (rateIndex < 0) {
        throw IllegalStateException("Abtastrate $sampleRate Hz wird für ADTS nicht unterstützt")
      }

      // Audio Object Type steht in den ersten 5 Bit der AudioSpecificConfig (csd-0).
      var audioObjectType = 2 // AAC-LC als Standard
      val csd = format.getByteBuffer("csd-0")
      if (csd != null && csd.remaining() >= 2) {
        audioObjectType = (csd.get(0).toInt() and 0xFF) shr 3
      }
      val profile = (audioObjectType - 1) and 0x03

      val maxInput = if (format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) {
        format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE).coerceAtLeast(8 * 1024)
      } else {
        64 * 1024
      }
      val buffer = ByteBuffer.allocate(maxInput)
      val frameBytes = ByteArray(maxInput)

      BufferedOutputStream(FileOutputStream(output), 64 * 1024).use { out ->
        while (true) {
          buffer.clear()
          val size = extractor.readSampleData(buffer, 0)
          if (size < 0) break

          val frameLength = size + 7
          val header = ByteArray(7)
          header[0] = 0xFF.toByte()
          header[1] = 0xF1.toByte() // MPEG-4, Layer 0, ohne CRC
          header[2] = ((profile shl 6) or (rateIndex shl 2) or ((channels shr 2) and 0x01)).toByte()
          header[3] = (((channels and 0x03) shl 6) or ((frameLength shr 11) and 0x03)).toByte()
          header[4] = ((frameLength shr 3) and 0xFF).toByte()
          header[5] = (((frameLength and 0x07) shl 5) or 0x1F).toByte()
          header[6] = 0xFC.toByte()

          buffer.position(0)
          buffer.get(frameBytes, 0, size)
          out.write(header)
          out.write(frameBytes, 0, size)
          extractor.advance()
        }
      }
    } finally {
      try {
        extractor.release()
      } catch (_: Exception) {
      }
    }
  }
}
