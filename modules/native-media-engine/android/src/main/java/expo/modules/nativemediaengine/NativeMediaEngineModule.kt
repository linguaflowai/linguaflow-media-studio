package expo.modules.nativemediaengine

import android.app.PictureInPictureParams
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.util.Rational
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.util.concurrent.ConcurrentLinkedQueue

class NativeMediaEngineModule : Module() {

  private val pendingSharedQueue = ConcurrentLinkedQueue<Map<String, String>>()
  private var lastHandledIntentHash: Int = 0

  private val sourcePicker = SourceDocumentPicker { appContext.reactContext }

  private val sourceWriter: SourceFileWriter by lazy {
    val ctx = appContext.reactContext ?: throw IllegalStateException("ReactContext unavailable")
    SourceFileWriter(ctx)
  }

  private val tagEditor: MetadataTagEditor by lazy {
    val ctx = appContext.reactContext ?: throw IllegalStateException("ReactContext unavailable")
    MetadataTagEditor(ctx)
  }

  private val editorEngine: MediaEditorEngine by lazy {
    val ctx = appContext.reactContext ?: throw IllegalStateException("ReactContext unavailable")
    MediaEditorEngine(ctx, tagEditor)
  }

  private val audioCompressor: AudioCompressor by lazy {
    val ctx = appContext.reactContext ?: throw IllegalStateException("ReactContext unavailable")
    AudioCompressor(ctx, tagEditor)
  }

  private val trialManager: TrialSecurityManager by lazy {
    val ctx = appContext.reactContext ?: throw IllegalStateException("ReactContext unavailable")
    TrialSecurityManager(ctx)
  }

  override fun definition() = ModuleDefinition {
    Name("NativeMediaEngine")

    OnCreate {
      appContext.currentActivity?.intent?.let { collectSharedUrisFromIntent(it) }
    }

    OnNewIntent { intent ->
      collectSharedUrisFromIntent(intent)
    }

    OnActivityResult { _, payload ->
      sourcePicker.handleResult(payload.requestCode, payload.resultCode, payload.data)
    }

    AsyncFunction("writeBackToSource") Coroutine { sourceUri: String, workingUri: String ->
      withContext(Dispatchers.IO) {
        val workingFile = tagEditor.resolveReadableFile(workingUri)
        sourceWriter.writeBack(sourceUri, workingFile)
      }
    }

    AsyncFunction("pickDocuments") { multiple: Boolean, promise: Promise ->
      sourcePicker.launch(appContext.currentActivity, multiple, false, null, promise)
    }

    AsyncFunction("requestWriteAccess") { sourceUri: String, promise: Promise ->
      sourcePicker.requestWriteAccess(appContext.currentActivity, sourceUri, promise)
    }

    AsyncFunction("pickSourceForWrite") { initialUri: String, promise: Promise ->
      sourcePicker.launch(appContext.currentActivity, false, true, initialUri, promise)
    }

    AsyncFunction("probeMedia") Coroutine { uri: String ->
      withContext(Dispatchers.IO) {
        tagEditor.probeMedia(uri)
      }
    }

    AsyncFunction("extractWaveformPeaks") Coroutine { uri: String, sampleCount: Int ->
      withContext(Dispatchers.Default) {
        editorEngine.extractWaveformPeaks(uri, sampleCount)
      }
    }

    AsyncFunction("trimAndExportMedia") Coroutine { request: Map<String, Any?> ->
      withContext(Dispatchers.IO) {
        editorEngine.trimAndExport(request)
      }
    }

    AsyncFunction("writeMediaMetadata") Coroutine { request: Map<String, Any?> ->
      withContext(Dispatchers.IO) {
        tagEditor.writeMetadata(request)
      }
    }

    AsyncFunction("compressAudioForAi") Coroutine { uri: String ->
      audioCompressor.compressForAi(uri)
    }

    AsyncFunction("consumePendingSharedFiles") Coroutine { ->
      withContext(Dispatchers.IO) {
        appContext.currentActivity?.intent?.let { collectSharedUrisFromIntent(it) }
        val drained = mutableListOf<Map<String, String>>()
        while (true) {
          val next = pendingSharedQueue.poll() ?: break
          drained.add(next)
        }
        drained
      }
    }

    AsyncFunction("getTrialSecurityStatus") Coroutine { ->
      withContext(Dispatchers.IO) {
        trialManager.getStatusMap()
      }
    }

    AsyncFunction("recordTrialUsage") Coroutine { kind: String ->
      withContext(Dispatchers.IO) {
        trialManager.recordUsage(kind)
      }
    }

    AsyncFunction("setDeveloperBypass") Coroutine { enabled: Boolean ->
      withContext(Dispatchers.IO) {
        trialManager.setDeveloperBypass(enabled)
      }
    }

    AsyncFunction("notifyProUnlocked") Coroutine { unlocked: Boolean ->
      withContext(Dispatchers.IO) {
        trialManager.setProUnlocked(unlocked)
      }
    }

    AsyncFunction("enterPictureInPicture") {
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val params = PictureInPictureParams.Builder()
          .setAspectRatio(Rational(16, 9))
          .build()
        activity.enterPictureInPictureMode(params)
      } else {
        false
      }
    }
  }
  private fun collectSharedUrisFromIntent(intent: Intent) {
    val action = intent.action ?: return
    if (action !in setOf(Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE, Intent.ACTION_VIEW)) {
      return
    }

    val intentSignature = System.identityHashCode(intent) xor
      (intent.dataString?.hashCode() ?: 0) xor
      (intent.clipData?.itemCount ?: 0)
    if (intentSignature == lastHandledIntentHash) {
      return
    }
    lastHandledIntentHash = intentSignature

    val uris = mutableListOf<Uri>()

    when (action) {
      Intent.ACTION_VIEW -> {
        intent.data?.let { uris.add(it) }
      }
      Intent.ACTION_SEND -> {
        val streamUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
          @Suppress("DEPRECATION")
          intent.getParcelableExtra(Intent.EXTRA_STREAM)
        }
        if (streamUri != null) {
          uris.add(streamUri)
        } else {
          intent.clipData?.let { clip ->
            for (i in 0 until clip.itemCount) {
              clip.getItemAt(i)?.uri?.let { uris.add(it) }
            }
          }
        }
      }
      Intent.ACTION_SEND_MULTIPLE -> {
        val streamUris = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
          @Suppress("DEPRECATION")
          intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
        }
        if (!streamUris.isNullOrEmpty()) {
          uris.addAll(streamUris)
        } else {
          intent.clipData?.let { clip ->
            for (i in 0 until clip.itemCount) {
              clip.getItemAt(i)?.uri?.let { uris.add(it) }
            }
          }
        }
      }
    }

    val ctx = appContext.reactContext ?: return
    for (uri in uris) {
      try {
        val copiedFile: File = tagEditor.resolveReadableFile(uri.toString())
        val mime = intent.type
          ?: ctx.contentResolver.getType(uri)
          ?: if (copiedFile.extension.lowercase() in setOf("mp4", "mkv", "webm", "mov", "3gp")) {
            "video/mp4"
          } else {
            "audio/mpeg"
          }
        pendingSharedQueue.offer(
          mapOf(
            "uri" to Uri.fromFile(copiedFile).toString(),
            "fileName" to copiedFile.name,
            "mimeType" to mime
          )
        )
      } catch (_: Exception) {
      }
    }
  }
}
