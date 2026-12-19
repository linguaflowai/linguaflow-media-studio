import {
  getTrialSecurityStatus,
  notifyProUnlocked,
  recordTrialUsage,
  setDeveloperBypass,
} from 'native-media-engine';
import { TrialAndPurchaseStatus } from '@/types/media';

/**
 * Testphase, Kauf-Status und Entwickler-Modus liegen dauerhaft im nativen
 * TrialSecurityManager (Android Keystore, SharedPreferences). Diese Datei
 * reicht nur noch an die native Schicht durch.
 */

export async function getOrInitTrialState(): Promise<TrialAndPurchaseStatus> {
  return getTrialSecurityStatus();
}

export async function consumeTrialQuota(
  kind: 'edit' | 'export'
): Promise<{ allowed: boolean; status: TrialAndPurchaseStatus }> {
  const current = await getTrialSecurityStatus();

  if (current.isProUnlocked || current.devBypassActive) {
    return { allowed: true, status: current };
  }

  if (current.isTrialExpired) {
    return { allowed: false, status: current };
  }

  const updated = await recordTrialUsage(kind);
  return { allowed: true, status: updated };
}

export async function markProUnlockedInKeystore(): Promise<TrialAndPurchaseStatus> {
  return notifyProUnlocked(true);
}

export async function setDeveloperBypassInKeystore(
  enabled: boolean
): Promise<TrialAndPurchaseStatus> {
  return setDeveloperBypass(enabled);
}
