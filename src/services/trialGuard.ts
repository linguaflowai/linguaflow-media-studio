import * as Application from 'expo-application';
import { getKeystoreTrialData, saveKeystoreTrialData } from 'native-media-engine';
import { TrialAndPurchaseStatus } from '@/types/media';

const TRIAL_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_FREE_EDITS = 5;
const MAX_FREE_EXPORTS = 5;

function parseInstallTimeMs(raw: string | undefined): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function parseNonNegativeInt(raw: string | undefined): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
}

export async function getOrInitTrialState(): Promise<TrialAndPurchaseStatus> {
  const existing = await getKeystoreTrialData();
  let installMs = parseInstallTimeMs(existing.installTimestampMs);

  if (installMs <= 0) {
    try {
      const nativeInstall = await Application.getInstallationTimeAsync();
      installMs = nativeInstall ? nativeInstall.getTime() : Date.now();
    } catch {
      installMs = Date.now();
    }
    await saveKeystoreTrialData({
      installTimestampMs: String(installMs),
      editsUsed: '0',
      exportsUsed: '0',
      proUnlocked: existing.proUnlocked === 'true' ? 'true' : 'false',
      devBypass: existing.devBypass === 'true' ? 'true' : 'false',
    });
  }

  const now = Date.now();
  const safeNow = Math.max(now, installMs);
  const daysElapsed = Math.floor((safeNow - installMs) / MS_PER_DAY);
  const daysRemaining = Math.max(0, TRIAL_DAYS - daysElapsed);

  const editsUsed = parseNonNegativeInt(existing.editsUsed);
  const exportsUsed = parseNonNegativeInt(existing.exportsUsed);
  const isProUnlocked = existing.proUnlocked === 'true';
  const devBypassActive = existing.devBypass === 'true';

  const quotaExhausted =
    editsUsed >= MAX_FREE_EDITS && exportsUsed >= MAX_FREE_EXPORTS;
  const isTrialExpired = daysRemaining <= 0 || quotaExhausted;

  return {
    installTimestampMs: installMs,
    daysElapsed,
    daysRemaining,
    editsUsed,
    editsLimit: MAX_FREE_EDITS,
    exportsUsed,
    exportsLimit: MAX_FREE_EXPORTS,
    isTrialExpired,
    isProUnlocked,
    devBypassActive,
  };
}

export async function consumeTrialQuota(
  kind: 'edit' | 'export'
): Promise<{ allowed: boolean; status: TrialAndPurchaseStatus }> {
  const current = await getOrInitTrialState();

  if (current.isProUnlocked || current.devBypassActive) {
    return { allowed: true, status: current };
  }

  if (current.daysRemaining <= 0) {
    return { allowed: false, status: current };
  }

  if (kind === 'edit' && current.editsUsed >= current.editsLimit) {
    return { allowed: false, status: current };
  }

  if (kind === 'export' && current.exportsUsed >= current.exportsLimit) {
    return { allowed: false, status: current };
  }

  const nextEdits = kind === 'edit' ? current.editsUsed + 1 : current.editsUsed;
  const nextExports =
    kind === 'export' ? current.exportsUsed + 1 : current.exportsUsed;

  await saveKeystoreTrialData({
    editsUsed: String(nextEdits),
    exportsUsed: String(nextExports),
  });

  const updated = await getOrInitTrialState();
  return { allowed: true, status: updated };
}

export async function markProUnlockedInKeystore(): Promise<TrialAndPurchaseStatus> {
  await saveKeystoreTrialData({ proUnlocked: 'true' });
  return getOrInitTrialState();
}

export async function setDeveloperBypassInKeystore(
  enabled: boolean
): Promise<TrialAndPurchaseStatus> {
  await saveKeystoreTrialData({ devBypass: enabled ? 'true' : 'false' });
  return getOrInitTrialState();
}
