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
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  Product,
  Purchase,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
} from 'expo-iap';
import {
  consumeTrialQuota,
  getOrInitTrialState,
  markProUnlockedInKeystore,
  setDeveloperBypassInKeystore,
} from '@/services/trialGuard';
import { TrialAndPurchaseStatus } from '@/types/media';

const DEFAULT_PRODUCT_ID =
  (Constants.expoConfig?.extra?.playStoreProductId as string | undefined) ||
  'linguaflow_media_studio_pro';

interface PurchaseContextValue {
  status: TrialAndPurchaseStatus;
  hasFullAccess: boolean;
  productPriceLabel: string | null;
  isBusy: boolean;
  refreshStatus: () => Promise<void>;
  consumeActionQuota: (kind: 'edit' | 'export') => Promise<boolean>;
  purchasePro: () => Promise<{ ok: boolean; error?: string }>;
  restorePurchases: () => Promise<{ ok: boolean; restored: boolean; error?: string }>;
  toggleDeveloperBypass: () => Promise<boolean>;
}

const INITIAL_STATUS: TrialAndPurchaseStatus = {
  installTimestampMs: Date.now(),
  daysElapsed: 0,
  daysRemaining: 7,
  editsUsed: 0,
  editsLimit: 5,
  exportsUsed: 0,
  exportsLimit: 5,
  isTrialExpired: false,
  isProUnlocked: false,
  devBypassActive: false,
};

const PurchaseContext = createContext<PurchaseContextValue | undefined>(undefined);

export const PurchaseProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [status, setStatus] = useState<TrialAndPurchaseStatus>(INITIAL_STATUS);
  const [product, setProduct] = useState<Product | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const refreshStatus = useCallback(async () => {
    const next = await getOrInitTrialState();
    setStatus(next);
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return;
    }

    let active = true;
    let updateSub: { remove: () => void } | null = null;
    let errorSub: { remove: () => void } | null = null;

    const setupIap = async () => {
      try {
        await initConnection();
        if (!active) return;

        const items = await fetchProducts({
          skus: [DEFAULT_PRODUCT_ID],
          type: 'in-app',
        });
        const firstItem = items?.[0];
        if (active && firstItem && firstItem.type === 'in-app') {
          setProduct(firstItem);
        }

        updateSub = purchaseUpdatedListener(async (purchase: Purchase) => {
          if (purchase.productId === DEFAULT_PRODUCT_ID) {
            try {
              await finishTransaction({ purchase, isConsumable: false });
            } catch {
              // Ignore already-acknowledged transaction
            }
            const next = await markProUnlockedInKeystore();
            if (active) {
              setStatus(next);
              setIsBusy(false);
            }
          }
        });

        errorSub = purchaseErrorListener(() => {
          if (active) {
            setIsBusy(false);
          }
        });
      } catch {
        // Offline or Play Services unavailable
      }
    };

    setupIap();

    return () => {
      active = false;
      updateSub?.remove();
      errorSub?.remove();
      endConnection().catch(() => {});
    };
  }, []);
  const consumeActionQuota = useCallback(
    async (kind: 'edit' | 'export'): Promise<boolean> => {
      const res = await consumeTrialQuota(kind);
      setStatus(res.status);
      return res.allowed;
    },
    []
  );

  const purchasePro = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    if (Platform.OS !== 'android') {
      return { ok: false, error: 'Google Play Billing is only available on Android.' };
    }
    setIsBusy(true);
    try {
      await requestPurchase({
        request: {
          google: {
            skus: [DEFAULT_PRODUCT_ID],
          },
        },
        type: 'in-app',
      });
      return { ok: true };
    } catch (err) {
      setIsBusy(false);
      const message =
        err instanceof Error ? err.message : 'Purchase could not be started.';
      return { ok: false, error: message };
    }
  }, []);

  const restorePurchases = useCallback(async (): Promise<{
    ok: boolean;
    restored: boolean;
    error?: string;
  }> => {
    if (Platform.OS !== 'android') {
      return { ok: false, restored: false, error: 'Android only.' };
    }
    setIsBusy(true);
    try {
      const purchases = await getAvailablePurchases();
      const hasPro = purchases.some((p) => p.productId === DEFAULT_PRODUCT_ID);
      if (hasPro) {
        const next = await markProUnlockedInKeystore();
        setStatus(next);
        setIsBusy(false);
        return { ok: true, restored: true };
      }
      setIsBusy(false);
      return { ok: true, restored: false };
    } catch (err) {
      setIsBusy(false);
      const message =
        err instanceof Error ? err.message : 'Restore failed.';
      return { ok: false, restored: false, error: message };
    }
  }, []);

  const toggleDeveloperBypass = useCallback(async (): Promise<boolean> => {
    const next = await setDeveloperBypassInKeystore(!status.devBypassActive);
    setStatus(next);
    return next.devBypassActive;
  }, [status.devBypassActive]);

  const hasFullAccess = useMemo(
    () =>
      status.isProUnlocked ||
      status.devBypassActive ||
      !status.isTrialExpired,
    [status]
  );

  const productPriceLabel = useMemo(() => {
    if (!product) return null;
    return product.displayPrice ?? null;
  }, [product]);

  const value = useMemo<PurchaseContextValue>(
    () => ({
      status,
      hasFullAccess,
      productPriceLabel,
      isBusy,
      refreshStatus,
      consumeActionQuota,
      purchasePro,
      restorePurchases,
      toggleDeveloperBypass,
    }),
    [
      status,
      hasFullAccess,
      productPriceLabel,
      isBusy,
      refreshStatus,
      consumeActionQuota,
      purchasePro,
      restorePurchases,
      toggleDeveloperBypass,
    ]
  );

  return (
    <PurchaseContext.Provider value={value}>
      {children}
    </PurchaseContext.Provider>
  );
};

export function usePurchase(): PurchaseContextValue {
  const ctx = useContext(PurchaseContext);
  if (!ctx) {
    throw new Error('usePurchase must be used within a PurchaseProvider');
  }
  return ctx;
}
