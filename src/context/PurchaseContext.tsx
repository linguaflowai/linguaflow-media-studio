import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import {
  endConnection,
  finishTransaction,
  getAvailablePurchases,
  getProducts,
  initConnection,
  Product,
  Purchase,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
} from 'react-native-iap';
import {
  getTrialSecurityStatus,
  notifyProUnlocked,
  recordTrialUsage,
  setDeveloperBypass,
} from 'native-media-engine';
import { TrialStatus } from '@/types/media';

const PRODUCT_ID: string =
  (Constants.expoConfig?.extra?.playStoreProductId as string | undefined) ||
  'linguaflow_media_studio_pro';

interface PurchaseContextValue {
  status: TrialStatus;
  hasFullAccess: boolean;
  productPriceLabel: string | null;
  isBusy: boolean;
  refreshStatus: () => Promise<void>;
  purchasePro: () => Promise<{ ok: boolean; error?: string }>;
  restorePurchases: () => Promise<{ ok: boolean; restored: boolean; error?: string }>;
  consumeActionQuota: (kind: 'edit' | 'export') => Promise<boolean>;
  toggleDeveloperBypass: () => Promise<boolean>;
}

const DEFAULT_STATUS: TrialStatus = {
  isProUnlocked: false,
  isDebugBuild: __DEV__,
  devBypassActive: __DEV__,
  trialStartedAtMs: null,
  trialExpiresAtMs: null,
  daysRemaining: 7,
  isTrialExpired: false,
  editsUsed: 0,
  editsLimit: 10,
  exportsUsed: 0,
  exportsLimit: 10,
  keystoreAnchored: false,
};

const PurchaseContext = createContext<PurchaseContextValue | undefined>(undefined);

export const PurchaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [status, setStatus] = useState<TrialStatus>(DEFAULT_STATUS);
  const [product, setProduct] = useState<Product | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const refreshStatus = useCallback(async () => {
    try {
      const next = await getTrialSecurityStatus();
      setStatus(next);
    } catch {
      // Keep current fallback status
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    refreshStatus();

    if (Platform.OS !== 'android') {
      return () => {
        mounted = false;
      };
    }

    let updateSub: ReturnType<typeof purchaseUpdatedListener> | null = null;
    let errorSub: ReturnType<typeof purchaseErrorListener> | null = null;

    (async () => {
      try {
        const connected = await initConnection();
        if (!connected || !mounted) return;

        const products = await getProducts({ skus: [PRODUCT_ID] });
        if (mounted && products.length > 0) {
          setProduct(products[0]);
        }

        const existing = await getAvailablePurchases();
        const ownsPro = existing.some((p) => p.productId === PRODUCT_ID);
        if (ownsPro && mounted) {
          const updated = await notifyProUnlocked(true);
          if (mounted) setStatus(updated);
        }

        updateSub = purchaseUpdatedListener(async (purchase: Purchase) => {
          if (purchase.productId === PRODUCT_ID) {
            try {
              await finishTransaction({ purchase, isConsumable: false });
            } catch {
              // Transaction may already be acknowledged
            }
            const updated = await notifyProUnlocked(true);
            if (mounted) {
              setStatus(updated);
              setIsBusy(false);
            }
          }
        });

        errorSub = purchaseErrorListener(() => {
          if (mounted) setIsBusy(false);
        });
      } catch {
        // Billing service unavailable (e.g. emulator without Play Store)
      }
    })();

    return () => {
      mounted = false;
      updateSub?.remove();
      errorSub?.remove();
      endConnection().catch(() => {});
    };
  }, [refreshStatus]);
  const hasFullAccess = useMemo(() => {
    return status.isProUnlocked || status.devBypassActive || !status.isTrialExpired;
  }, [status]);

  const purchasePro = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (Platform.OS !== 'android') {
      return { ok: false, error: 'ANDROID_ONLY' };
    }
    setIsBusy(true);
    try {
      await requestPurchase({ skus: [PRODUCT_ID] });
      return { ok: true };
    } catch (err) {
      setIsBusy(false);
      const message = err instanceof Error ? err.message : 'PURCHASE_FAILED';
      return { ok: false, error: message };
    }
  }, []);

  const restorePurchases = useCallback(async (): Promise<{
    ok: boolean;
    restored: boolean;
    error?: string;
  }> => {
    if (Platform.OS !== 'android') {
      return { ok: false, restored: false, error: 'ANDROID_ONLY' };
    }
    setIsBusy(true);
    try {
      const purchases = await getAvailablePurchases();
      const ownsPro = purchases.some((p) => p.productId === PRODUCT_ID);
      if (ownsPro) {
        const updated = await notifyProUnlocked(true);
        setStatus(updated);
      }
      setIsBusy(false);
      return { ok: true, restored: ownsPro };
    } catch (err) {
      setIsBusy(false);
      const message = err instanceof Error ? err.message : 'RESTORE_FAILED';
      return { ok: false, restored: false, error: message };
    }
  }, []);

  const consumeActionQuota = useCallback(
    async (kind: 'edit' | 'export'): Promise<boolean> => {
      if (status.isProUnlocked || status.devBypassActive) {
        return true;
      }
      if (status.isTrialExpired) {
        return false;
      }
      const next = await recordTrialUsage(kind);
      setStatus(next);
      return !next.isTrialExpired;
    },
    [status]
  );

  const toggleDeveloperBypass = useCallback(async (): Promise<boolean> => {
    const nextValue = !status.devBypassActive;
    const updated = await setDeveloperBypass(nextValue);
    setStatus(updated);
    return updated.devBypassActive;
  }, [status.devBypassActive]);

  const value = useMemo<PurchaseContextValue>(
    () => ({
      status,
      hasFullAccess,
      productPriceLabel: product?.localizedPrice ?? null,
      isBusy,
      refreshStatus,
      purchasePro,
      restorePurchases,
      consumeActionQuota,
      toggleDeveloperBypass,
    }),
    [
      status,
      hasFullAccess,
      product?.localizedPrice,
      isBusy,
      refreshStatus,
      purchasePro,
      restorePurchases,
      consumeActionQuota,
      toggleDeveloperBypass,
    ]
  );

  return <PurchaseContext.Provider value={value}>{children}</PurchaseContext.Provider>;
};

export function usePurchase(): PurchaseContextValue {
  const ctx = useContext(PurchaseContext);
  if (!ctx) {
    throw new Error('usePurchase must be used within a PurchaseProvider');
  }
  return ctx;
}

