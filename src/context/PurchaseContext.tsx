import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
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

export type PurchaseEventType =
  | 'success'
  | 'cancelled'
  | 'productUnavailable'
  | 'pending'
  | 'error';

export interface PurchaseEvent {
  id: number;
  type: PurchaseEventType;
  message?: string;
  timestampMs: number;
}

const EVENT_DEDUPE_WINDOW_MS = 1500;

function isCancelError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as Record<string, unknown>;
  const code = String(rec.code ?? '').toLowerCase();
  const message = String(rec.message ?? '').toLowerCase();
  return code.includes('cancel') || message.includes('cancel');
}

/** Nur ein abgeschlossener Kauf der Vollversion zählt (kein "pending" oder "unknown"). */
function isCompletedPro(purchase: Purchase): boolean {
  return purchase.productId === DEFAULT_PRODUCT_ID && purchase.purchaseState === 'purchased';
}

interface PurchaseContextValue {
  status: TrialAndPurchaseStatus;
  purchaseEvent: PurchaseEvent | null;
  clearPurchaseEvent: () => void;
  hasFullAccess: boolean;
  productPriceLabel: string | null;
  isBusy: boolean;
  refreshStatus: () => Promise<void>;
  consumeActionQuota: (kind: 'edit' | 'export') => Promise<boolean>;
  purchasePro: () => Promise<{ ok: boolean; error?: string }>;
  restorePurchases: () => Promise<{
    ok: boolean;
    restored: boolean;
    pending?: boolean;
    error?: string;
  }>;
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
  const [purchaseEvent, setPurchaseEvent] = useState<PurchaseEvent | null>(null);
  const eventCounterRef = useRef(0);
  const lastEventRef = useRef<{ type: PurchaseEventType; at: number } | null>(
    null
  );

  const emitPurchaseEvent = useCallback(
    (type: PurchaseEventType, message?: string) => {
      const now = Date.now();
      const last = lastEventRef.current;
      // Play Billing can report one failure via listener AND via a thrown error.
      if (last && last.type === type && now - last.at < EVENT_DEDUPE_WINDOW_MS) {
        return;
      }
      lastEventRef.current = { type, at: now };
      eventCounterRef.current += 1;
      setPurchaseEvent({
        id: eventCounterRef.current,
        type,
        message,
        timestampMs: now,
      });
    },
    []
  );

  const clearPurchaseEvent = useCallback(() => {
    setPurchaseEvent(null);
  }, []);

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

    // Schaltet nur frei, nie ab. Ausstehende (pending) Käufe zählen nicht.
    const grantPro = async (purchase: Purchase) => {
      try {
        await finishTransaction({ purchase, isConsumable: false });
      } catch {
        // Bereits bestätigt; sonst wird es beim nächsten Start erneut versucht
      }
      const next = await markProUnlockedInKeystore();
      if (active) {
        setStatus(next);
      }
    };

    // Die Listener stehen vor initConnection, damit kein Kauf-Ereignis verloren geht.
    const updateSub = purchaseUpdatedListener(async (purchase: Purchase) => {
      if (purchase.productId !== DEFAULT_PRODUCT_ID) return;

      if (isCompletedPro(purchase)) {
        await grantPro(purchase);
        if (active) {
          setIsBusy(false);
          emitPurchaseEvent('success');
        }
      } else if (active) {
        setIsBusy(false);
        if (purchase.purchaseState === 'pending') {
          emitPurchaseEvent('pending');
        }
      }
    });

    const errorSub = purchaseErrorListener((error) => {
      if (active) {
        setIsBusy(false);
        if (isCancelError(error)) {
          emitPurchaseEvent('cancelled');
        } else {
          emitPurchaseEvent('error', error instanceof Error ? error.message : undefined);
        }
      }
    });

    const setupIap = async () => {
      try {
        await initConnection();
      } catch {
        // Offline oder Play-Dienste nicht verfügbar
        return;
      }
      if (!active) return;

      // Abgleich beim Start: vorhandenen Kauf freischalten
      try {
        const purchases = await getAvailablePurchases();
        const owned = purchases.find(isCompletedPro);
        if (owned) {
          await grantPro(owned);
        }
      } catch {
        // Der gespeicherte Stand bleibt unverändert
      }

      try {
        const items = await fetchProducts({
          skus: [DEFAULT_PRODUCT_ID],
          type: 'in-app',
        });
        const firstItem = items?.[0];
        if (active && firstItem && firstItem.type === 'in-app') {
          setProduct(firstItem);
        }
      } catch {
        // purchasePro versucht es später erneut
      }
    };

    setupIap();

    return () => {
      active = false;
      updateSub.remove();
      errorSub.remove();
      endConnection().catch(() => {});
    };
  }, [emitPurchaseEvent]);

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
      let currentProduct = product;
      if (!currentProduct) {
        // Product was not loaded at startup (offline, Play Services not ready): retry once.
        try {
          const items = await fetchProducts({
            skus: [DEFAULT_PRODUCT_ID],
            type: 'in-app',
          });
          const firstItem = items?.[0];
          if (firstItem && firstItem.type === 'in-app') {
            currentProduct = firstItem;
            setProduct(firstItem);
          }
        } catch {
          // Handled below as "product unavailable"
        }
      }
      if (!currentProduct) {
        setIsBusy(false);
        emitPurchaseEvent('productUnavailable');
        return { ok: false, error: 'Product not available.' };
      }

      await requestPurchase({
        request: {
          google: {
            skus: [DEFAULT_PRODUCT_ID],
          },
        },
        type: 'in-app',
      });
      // Result (success, cancel, error) is delivered via the purchase listeners.
      return { ok: true };
    } catch (err) {
      setIsBusy(false);
      if (isCancelError(err)) {
        emitPurchaseEvent('cancelled');
      } else {
        emitPurchaseEvent('error', err instanceof Error ? err.message : undefined);
      }
      const message =
        err instanceof Error ? err.message : 'Purchase could not be started.';
      return { ok: false, error: message };
    }
  }, [emitPurchaseEvent, product]);

  const restorePurchases = useCallback(async (): Promise<{
    ok: boolean;
    restored: boolean;
    pending?: boolean;
    error?: string;
  }> => {
    if (Platform.OS !== 'android') {
      return { ok: false, restored: false, error: 'Android only.' };
    }
    setIsBusy(true);
    try {
      const purchases = await getAvailablePurchases();
      const owned = purchases.find(isCompletedPro);
      if (owned) {
        try {
          await finishTransaction({ purchase: owned, isConsumable: false });
        } catch {
          // Bereits bestätigt
        }
        const next = await markProUnlockedInKeystore();
        setStatus(next);
        setIsBusy(false);
        return { ok: true, restored: true };
      }
      setIsBusy(false);
      const pending = purchases.some(
        (p) => p.productId === DEFAULT_PRODUCT_ID && p.purchaseState === 'pending'
      );
      return { ok: true, restored: false, pending };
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
      purchaseEvent,
      clearPurchaseEvent,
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
      purchaseEvent,
      clearPurchaseEvent,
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
