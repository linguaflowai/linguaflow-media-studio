package expo.modules.nativemediaengine

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.security.KeyStore
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlin.math.ceil
import kotlin.math.max

class TrialSecurityManager(private val context: Context) {

  companion object {
    private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
    private const val KEY_ALIAS = "linguaflow_media_studio_trial_anchor_v1"
    private const val PREFS_NAME = "lf_media_studio_trial_vault"
    private const val KEY_BLOB = "anchored_payload"
    private const val KEY_IV = "anchored_iv"
    private const val KEY_DEV_BYPASS = "dev_bypass_enabled"
    private const val KEY_PRO_UNLOCKED = "pro_unlocked_flag"

    const val TRIAL_DURATION_DAYS = 7L
    const val TRIAL_DURATION_MS = TRIAL_DURATION_DAYS * 24L * 60L * 60L * 1000L
    const val EDITS_LIMIT = 10
    const val EXPORTS_LIMIT = 10
  }

  private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  private data class TrialVaultData(
    val startedAtWallMs: Long,
    val lastSeenWallMs: Long,
    val lastSeenElapsedMs: Long,
    val editsUsed: Int,
    val exportsUsed: Int,
    val clockTampered: Boolean
  )

  fun isDebugSignedBuild(): Boolean {
    return try {
      val pm = context.packageManager
      val pkgName = context.packageName
      val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        val pkgInfo = pm.getPackageInfo(pkgName, PackageManager.GET_SIGNING_CERTIFICATES)
        val signingInfo = pkgInfo.signingInfo ?: return false
        if (signingInfo.hasMultipleSigners()) {
          signingInfo.apkContentsSigners
        } else {
          signingInfo.signingCertificateHistory
        }
      } else {
        @Suppress("DEPRECATION")
        pm.getPackageInfo(pkgName, PackageManager.GET_SIGNATURES).signatures
      } ?: return false

      val certFactory = CertificateFactory.getInstance("X.509")
      for (sig in signatures) {
        val cert = certFactory.generateCertificate(
          ByteArrayInputStream(sig.toByteArray())
        ) as? X509Certificate ?: continue
        val subjectDn = cert.subjectX500Principal.name
        if (subjectDn.contains("CN=Android Debug", ignoreCase = true)) {
          return true
        }
      }
      false
    } catch (_: Exception) {
      false
    }
  }

  private fun getOrCreateSecretKey(): SecretKey? {
    return try {
      val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
      val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
      if (existing != null) return existing

      val keyGenerator = KeyGenerator.getInstance(
        KeyProperties.KEY_ALGORITHM_AES,
        KEYSTORE_PROVIDER
      )
      val spec = KeyGenParameterSpec.Builder(
        KEY_ALIAS,
        KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
      )
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build()

      keyGenerator.init(spec)
      keyGenerator.generateKey()
    } catch (_: Exception) {
      null
    }
  }

  private fun readVault(): Pair<TrialVaultData, Boolean> {
    val nowWall = System.currentTimeMillis()
    val nowElapsed = SystemClock.elapsedRealtime()
    val secretKey = getOrCreateSecretKey()

    val encodedBlob = prefs.getString(KEY_BLOB, null)
    val encodedIv = prefs.getString(KEY_IV, null)

    if (secretKey != null && !encodedBlob.isNullOrEmpty() && !encodedIv.isNullOrEmpty()) {
      try {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        val iv = Base64.decode(encodedIv, Base64.NO_WRAP)
        cipher.init(Cipher.DECRYPT_MODE, secretKey, GCMParameterSpec(128, iv))
        val plainBytes = cipher.doFinal(Base64.decode(encodedBlob, Base64.NO_WRAP))
        val json = JSONObject(String(plainBytes, Charsets.UTF_8))

        val startedAt = json.optLong("startedAtWallMs", nowWall)
        val lastWall = json.optLong("lastSeenWallMs", startedAt)
        val lastElapsed = json.optLong("lastSeenElapsedMs", nowElapsed)
        val edits = json.optInt("editsUsed", 0)
        val exports = json.optInt("exportsUsed", 0)
        val prevTampered = json.optBoolean("clockTampered", false)

        val wallRewound = nowWall + 120_000L < lastWall
        val elapsedDelta = if (nowElapsed >= lastElapsed) nowElapsed - lastElapsed else 0L
        val effectiveWall = max(nowWall, lastWall + elapsedDelta)

        val updated = TrialVaultData(
          startedAtWallMs = startedAt,
          lastSeenWallMs = effectiveWall,
          lastSeenElapsedMs = nowElapsed,
          editsUsed = edits,
          exportsUsed = exports,
          clockTampered = prevTampered || wallRewound
        )
        writeVault(updated)
        return updated to true
      } catch (_: Exception) {
        // Ciphertext tampered or keystore invalidated -> treat as expired anchor
        val tampered = TrialVaultData(
          startedAtWallMs = nowWall - TRIAL_DURATION_MS - 1000L,
          lastSeenWallMs = nowWall,
          lastSeenElapsedMs = nowElapsed,
          editsUsed = EDITS_LIMIT,
          exportsUsed = EXPORTS_LIMIT,
          clockTampered = true
        )
        writeVault(tampered)
        return tampered to (secretKey != null)
      }
    }

    val initial = TrialVaultData(
      startedAtWallMs = nowWall,
      lastSeenWallMs = nowWall,
      lastSeenElapsedMs = nowElapsed,
      editsUsed = 0,
      exportsUsed = 0,
      clockTampered = false
    )
    val anchored = writeVault(initial)
    return initial to anchored
  }
  private fun writeVault(data: TrialVaultData): Boolean {
    val secretKey = getOrCreateSecretKey() ?: return false
    return try {
      val json = JSONObject().apply {
        put("startedAtWallMs", data.startedAtWallMs)
        put("lastSeenWallMs", data.lastSeenWallMs)
        put("lastSeenElapsedMs", data.lastSeenElapsedMs)
        put("editsUsed", data.editsUsed)
        put("exportsUsed", data.exportsUsed)
        put("clockTampered", data.clockTampered)
      }
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.ENCRYPT_MODE, secretKey)
      val cipherBytes = cipher.doFinal(json.toString().toByteArray(Charsets.UTF_8))
      val ivBase64 = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
      val blobBase64 = Base64.encodeToString(cipherBytes, Base64.NO_WRAP)

      prefs.edit()
        .putString(KEY_IV, ivBase64)
        .putString(KEY_BLOB, blobBase64)
        .apply()
      true
    } catch (_: Exception) {
      false
    }
  }

  fun setDeveloperBypass(enabled: Boolean): Map<String, Any?> {
    prefs.edit().putBoolean(KEY_DEV_BYPASS, enabled).apply()
    return getStatusMap()
  }

  fun setProUnlocked(unlocked: Boolean): Map<String, Any?> {
    prefs.edit().putBoolean(KEY_PRO_UNLOCKED, unlocked).apply()
    return getStatusMap()
  }

  fun recordUsage(kind: String): Map<String, Any?> {
    val (current, _) = readVault()
    val next = when (kind) {
      "edit" -> current.copy(editsUsed = current.editsUsed + 1)
      "export" -> current.copy(exportsUsed = current.exportsUsed + 1)
      else -> current
    }
    writeVault(next)
    return getStatusMap()
  }

  fun getStatusMap(): Map<String, Any?> {
    val (vault, anchored) = readVault()
    val isDebug = isDebugSignedBuild()
    val devBypass = BuildConfig.LF_DEV_UNLOCK &&
      prefs.getBoolean(KEY_DEV_BYPASS, isDebug)
    val isPro = prefs.getBoolean(KEY_PRO_UNLOCKED, false)

    val expiresAt = vault.startedAtWallMs + TRIAL_DURATION_MS
    val remainingMs = max(0L, expiresAt - vault.lastSeenWallMs)
    val daysRemaining = if (remainingMs <= 0L) {
      0
    } else {
      ceil(remainingMs.toDouble() / (24.0 * 60.0 * 60.0 * 1000.0)).toInt()
    }

    val quotaExhausted = vault.editsUsed >= EDITS_LIMIT || vault.exportsUsed >= EXPORTS_LIMIT
    val timeExpired = remainingMs <= 0L || vault.clockTampered
    val isTrialExpired = !isPro && !devBypass && (timeExpired || quotaExhausted)

    return mapOf(
      "isProUnlocked" to isPro,
      "isDebugBuild" to isDebug,
      "devBypassActive" to devBypass,
      "devUnlockAllowed" to BuildConfig.LF_DEV_UNLOCK,
      "trialStartedAtMs" to vault.startedAtWallMs,
      "trialExpiresAtMs" to expiresAt,
      "daysRemaining" to daysRemaining,
      "isTrialExpired" to isTrialExpired,
      "editsUsed" to vault.editsUsed,
      "editsLimit" to EDITS_LIMIT,
      "exportsUsed" to vault.exportsUsed,
      "exportsLimit" to EXPORTS_LIMIT,
      "keystoreAnchored" to anchored
    )
  }
}
