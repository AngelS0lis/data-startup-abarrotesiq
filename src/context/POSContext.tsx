import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  CartItem,
  CashMovement,
  CashShift,
  Customer,
  PaymentMethod,
  POSTab,
  Product,
  Sale,
  StoreSettings,
  User
} from '../types';
import {
  MASTER_AUTH_CONFIG,
  createFreshDailyCashShift,
  INITIAL_CUSTOMERS,
  INITIAL_PRODUCTS,
  INITIAL_SALES,
  INITIAL_SETTINGS,
  INITIAL_USERS
} from '../data/initialData';
import { soundEffects } from '../utils/audio';
import {
  applyThemeColor,
  getInitialThemeColor,
  applyHeaderColor,
  getInitialHeaderColor
} from '../utils/themeColors';
import {
  hashMasterUsername,
  hashMasterPassword,
  hashStaffPin,
  hashCloudSyncChannel
} from '../utils/authCrypto';
import {
  CLIENT_INSTANCE_ID,
  CloudSyncPayload,
  mergeOfflineAndCloudState,
  pullCloudState,
  pushCloudState,
  SYNC_CHANNEL_STORAGE_KEY,
  SYNC_UPDATED_AT_KEY
} from '../utils/cloudSync';
import {
  loadPendingMetaSync,
  readOfflineDB,
  writeOfflineDB
} from '../utils/offlineDb';

interface CompleteSaleParams {
  paymentMethod: PaymentMethod;
  amountPaid: number;
  customerId?: string;
  cashier?: string;
  discount?: number;
}

interface POSContextType {
  // State
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  cart: CartItem[];
  sales: Sale[];
  customers: Customer[];
  cashShift: CashShift;
  settings: StoreSettings;
  activeTab: POSTab;
  setActiveTab: (tab: POSTab) => void;

  // Cart operations
  addToCart: (product: Product, quantity?: number, isBulk?: boolean, bulkAmountInPesos?: number) => void;
  updateCartItemQuantity: (id: string, quantity: number) => void;
  removeFromCart: (id: string) => void;
  clearCart: () => void;
  cartSubtotal: number;
  cartTotalCount: number;

  // Sale completion
  completeSale: (params: CompleteSaleParams) => Sale | null;
  cancelSale: (saleId: string) => void;
  resetSales: (options?: { restoreStock?: boolean; resetShiftSales?: boolean }) => void;

  // Inventory operations
  addProduct: (product: Omit<Product, 'id'>) => void;
  updateProduct: (product: Product) => void;
  deleteProduct: (id: string) => void;
  adjustStock: (id: string, quantityToAdd: number) => void;
  resetAllData: () => void;

  // Customer / Fiado operations
  addCustomer: (customer: Omit<Customer, 'id' | 'balance' | 'history'>) => void;
  deleteCustomer: (customerId: string) => void;
  addCustomerPayment: (customerId: string, amount: number, note: string) => void;

  // Cash Shift operations
  addCashMovement: (type: 'entrada' | 'salida', amount: number, reason: string) => boolean;
  closeShift: (countedCash: number) => void;
  startNewShift: (initialCash: number) => void;

  // Settings
  updateSettings: (newSettings: StoreSettings) => void;

  // Theme, Color & High Contrast
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setTheme: (theme: 'light' | 'dark') => void;
  primaryColor: string;
  setPrimaryColor: (color: string) => void;
  headerBgColor: string;
  setHeaderBgColor: (color: string) => void;
  highContrast: boolean;
  toggleHighContrast: () => void;

  // Kiosk Mode
  setKioskMode: (enabled: boolean) => void;
  verifyAdminOrKioskPin: (pin: string) => boolean;

  // Master System Login & Staff Shift Session
  isSystemAuthenticated: boolean;
  masterLogin: (username: string, password: string) => { success: boolean; error?: string };
  masterLogout: () => void;
  currentUser: User | null;
  users: User[];
  login: (usernameOrId: string, pin: string) => { success: boolean; error?: string };
  logout: () => void;
  switchUser: (userId: string, pin: string) => { success: boolean; error?: string };
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  authModalMode: 'login' | 'switch';
  setAuthModalMode: (mode: 'login' | 'switch') => void;

  // Offline-First Local DB & Cloud Sync Status
  isOnline: boolean;
  pendingSyncCount: number;
  syncStatus: 'synced' | 'offline' | 'syncing';
  syncNow: () => Promise<void>;
}

const POSContext = createContext<POSContextType | undefined>(undefined);

const STORAGE_KEYS = {
  PRODUCTS: 'pos_abarrotes_products_v5',
  SALES: 'pos_abarrotes_sales_v5',
  CUSTOMERS: 'pos_abarrotes_customers_v5',
  SHIFT: 'pos_abarrotes_shift_v5',
  SETTINGS: 'pos_abarrotes_settings_v5',
  SESSION: 'pos_abarrotes_session_v5'
};

const MASTER_SESSION_KEY = 'pos_abarrotes_master_auth_v6';

// Purge legacy storage keys
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    [
      'pos_abarrotes_products_v1',
      'pos_abarrotes_sales_v1',
      'pos_abarrotes_customers_v1',
      'pos_abarrotes_shift_v1',
      'pos_abarrotes_settings_v1',
      'pos_abarrotes_users_v1',
      'pos_abarrotes_session_v1',
      'pos_offline_sales_queue_v1',
      'pos_google_sheets_id',
      'pos_abarrotes_products_v2',
      'pos_abarrotes_sales_v2',
      'pos_abarrotes_customers_v2',
      'pos_abarrotes_shift_v2',
      'pos_abarrotes_settings_v2',
      'pos_abarrotes_users_v2',
      'pos_abarrotes_session_v2',
      'pos_abarrotes_products_v3',
      'pos_abarrotes_sales_v3',
      'pos_abarrotes_customers_v3',
      'pos_abarrotes_shift_v3',
      'pos_abarrotes_settings_v3',
      'pos_abarrotes_users_v3',
      'pos_abarrotes_session_v3',
      'pos_offline_sales_queue_v3',
      'pos_abarrotes_products_v4',
      'pos_abarrotes_sales_v4',
      'pos_abarrotes_customers_v4',
      'pos_abarrotes_shift_v4',
      'pos_abarrotes_settings_v4',
      'pos_abarrotes_session_v4'
    ].forEach((k) => window.localStorage.removeItem(k));
  }
  if (typeof window !== 'undefined' && window.indexedDB) {
    window.indexedDB.deleteDatabase('AbarrotesPOS_DB');
    window.indexedDB.deleteDatabase('AbarrotesIQ_POS_DB_v3');
  }
} catch {
  // ignore
}

export const POSProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<POSTab>('pos');

  // Master authentication gate (persisted permanently on trusted device until explicit logout)
  const [isSystemAuthenticated, setIsSystemAuthenticated] = useState<boolean>(() => {
    try {
      if (typeof window === 'undefined') return false;
      return (
        window.localStorage.getItem(MASTER_SESSION_KEY) === '1' ||
        window.sessionStorage.getItem(MASTER_SESSION_KEY) === '1'
      );
    } catch {
      return false;
    }
  });

  // Cloud sync channel ID (derived privately at login, never stored in source code)
  const [syncChannelId, setSyncChannelId] = useState<string>(() => {
    try {
      return typeof window !== 'undefined'
        ? window.localStorage.getItem(SYNC_CHANNEL_STORAGE_KEY) || ''
        : '';
    } catch {
      return '';
    }
  });

  const lastUpdatedAtRef = useRef<number>(
    (() => {
      try {
        return typeof window !== 'undefined'
          ? Number(window.localStorage.getItem(SYNC_UPDATED_AT_KEY) || '0') || 0
          : 0;
      } catch {
        return 0;
      }
    })()
  );
  const applyingRemoteRef = useRef<boolean>(false);
  const hasMountedSyncRef = useRef<boolean>(false);
  const isSyncRunningRef = useRef<boolean>(false);
  const pushDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => {
    return loadPendingMetaSync().pendingCount;
  });
  const pendingCountRef = useRef<number>(pendingSyncCount);
  const [syncStatus, setSyncStatus] = useState<'synced' | 'offline' | 'syncing'>(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return 'offline';
    return loadPendingMetaSync().pendingCount > 0 ? 'offline' : 'synced';
  });

  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
      return saved ? JSON.parse(saved) : INITIAL_PRODUCTS;
    } catch {
      return INITIAL_PRODUCTS;
    }
  });

  const [cart, setCart] = useState<CartItem[]>([]);

  const [sales, setSales] = useState<Sale[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SALES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.mode === 'delta' && Array.isArray(parsed.added)) {
          const canceledSet = new Set<string>(parsed.canceledIds || []);
          const base = parsed.wasReset
            ? []
            : INITIAL_SALES.filter((s) => !canceledSet.has(s.id));
          return [...parsed.added, ...base];
        }
      }
      return INITIAL_SALES;
    } catch {
      return INITIAL_SALES;
    }
  });

  const [customers, setCustomers] = useState<Customer[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.CUSTOMERS);
      return saved ? JSON.parse(saved) : INITIAL_CUSTOMERS;
    } catch {
      return INITIAL_CUSTOMERS;
    }
  });

  // Always start fresh on a new calendar day (never preload historical shift movements as today's shift)
  const [cashShift, setCashShift] = useState<CashShift>(() => {
    try {
      const now = new Date();
      const todayPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}`;
      const saved = localStorage.getItem(STORAGE_KEYS.SHIFT);
      if (saved) {
        const parsed: CashShift = JSON.parse(saved);
        if (parsed && parsed.openedAt && parsed.openedAt.startsWith(todayPrefix)) {
          return parsed;
        }
      }
      return createFreshDailyCashShift();
    } catch {
      return createFreshDailyCashShift();
    }
  });

  const [settings, setSettings] = useState<StoreSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      return saved ? JSON.parse(saved) : INITIAL_SETTINGS;
    } catch {
      return INITIAL_SETTINGS;
    }
  });

  const [users] = useState<User[]>(INITIAL_USERS);

  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const savedSession = localStorage.getItem(STORAGE_KEYS.SESSION);
      if (savedSession) {
        const parsed: User = JSON.parse(savedSession);
        const match = INITIAL_USERS.find((u) => u.id === parsed.id);
        if (match) return match;
      }
      return INITIAL_USERS[0] || null;
    } catch {
      return INITIAL_USERS[0] || null;
    }
  });

  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'switch'>('login');

  // Theme & High Contrast state
  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('pos_theme');
      if (saved === 'dark' || saved === 'light') return saved;
      return 'light';
    } catch {
      return 'light';
    }
  });

  const [highContrast, setHighContrastState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('pos_high_contrast') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('pos_theme', theme);
      if (theme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      const winAny = window as any;
      if (winAny?.chrome?.webview?.postMessage) {
        winAny.chrome.webview.postMessage(theme === 'dark' ? 'THEME_DARK' : 'THEME_LIGHT');
      }
    } catch {}
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('pos_high_contrast', highContrast ? 'true' : 'false');
      if (highContrast) {
        document.documentElement.classList.add('high-contrast');
      } else {
        document.documentElement.classList.remove('high-contrast');
      }
    } catch {}
  }, [highContrast]);

  const toggleTheme = () => {
    setThemeState((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      setSettings((s) => ({ ...s, theme: next }));
      return next;
    });
  };

  const setTheme = (newTheme: 'light' | 'dark') => {
    setThemeState(newTheme);
    setSettings((s) => ({ ...s, theme: newTheme }));
  };

  const toggleHighContrast = () => {
    setHighContrastState((prev) => {
      const next = !prev;
      setSettings((s) => ({ ...s, highContrast: next }));
      return next;
    });
  };

  const [primaryColor, setPrimaryColorState] = useState<string>(() => {
    try {
      if (settings?.primaryColor) return settings.primaryColor;
      return getInitialThemeColor();
    } catch {
      return 'emerald';
    }
  });

  useEffect(() => {
    applyThemeColor(primaryColor);
  }, [primaryColor]);

  const setPrimaryColor = (color: string) => {
    setPrimaryColorState(color);
    applyThemeColor(color);
    setSettings((s) => ({ ...s, primaryColor: color }));
  };

  const [headerBgColor, setHeaderBgColorState] = useState<string>(() => {
    try {
      if (settings?.headerBgColor) return settings.headerBgColor;
      return getInitialHeaderColor();
    } catch {
      return 'slate-900';
    }
  });

  useEffect(() => {
    applyHeaderColor(headerBgColor);
  }, [headerBgColor]);

  const setHeaderBgColor = (color: string) => {
    setHeaderBgColorState(color);
    applyHeaderColor(color);
    setSettings((s) => ({ ...s, headerBgColor: color }));
  };

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(products));
    } catch {}
  }, [products]);

  useEffect(() => {
    try {
      const initialIds = new Set(INITIAL_SALES.map((s) => s.id));
      const currentIds = new Set(sales.map((s) => s.id));
      const added = sales.filter((s) => !initialIds.has(s.id));
      const canceledIds = INITIAL_SALES.filter((s) => !currentIds.has(s.id)).map((s) => s.id);
      const wasReset = sales.length === 0 || canceledIds.length === INITIAL_SALES.length;
      localStorage.setItem(
        STORAGE_KEYS.SALES,
        JSON.stringify({
          mode: 'delta',
          wasReset,
          added,
          canceledIds: wasReset ? [] : canceledIds
        })
      );
    } catch {}
  }, [sales]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(customers));
    } catch {}
  }, [customers]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SHIFT, JSON.stringify(cashShift));
    } catch {}
  }, [cashShift]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch {}
  }, [settings]);

  const getTodayPrefix = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
  };

  const buildCurrentPayload = (tsOverride?: number): CloudSyncPayload => {
    const initialIds = new Set(INITIAL_SALES.map((s) => s.id));
    const currentIds = new Set(sales.map((s) => s.id));
    const added = sales.filter((s) => !initialIds.has(s.id));
    const canceledIds = INITIAL_SALES.filter((s) => !currentIds.has(s.id)).map((s) => s.id);
    const wasReset = sales.length === 0 || canceledIds.length === INITIAL_SALES.length;

    return {
      version: 1,
      updatedAt: tsOverride ?? lastUpdatedAtRef.current ?? Date.now(),
      deviceId: CLIENT_INSTANCE_ID,
      products,
      salesDelta: {
        mode: 'delta',
        wasReset,
        added,
        canceledIds: wasReset ? [] : canceledIds
      },
      customers,
      cashShift,
      settings
    };
  };

  const applyPayloadToState = (payload: CloudSyncPayload) => {
    applyingRemoteRef.current = true;
    lastUpdatedAtRef.current = payload.updatedAt;
    try {
      localStorage.setItem(SYNC_UPDATED_AT_KEY, String(payload.updatedAt));
    } catch {}

    if (Array.isArray(payload.products) && payload.products.length > 0) {
      setProducts(payload.products);
    }
    if (payload.salesDelta && payload.salesDelta.mode === 'delta') {
      const canceledSet = new Set<string>(payload.salesDelta.canceledIds || []);
      const base = payload.salesDelta.wasReset
        ? []
        : INITIAL_SALES.filter((s) => !canceledSet.has(s.id));
      setSales([...(payload.salesDelta.added || []), ...base]);
    }
    if (Array.isArray(payload.customers)) {
      setCustomers(payload.customers);
    }
    if (payload.cashShift && payload.cashShift.openedAt) {
      if (payload.cashShift.openedAt.startsWith(getTodayPrefix())) {
        setCashShift(payload.cashShift);
      }
    }
    if (payload.settings) {
      setSettings(payload.settings);
      if (payload.settings.theme) {
        setThemeState(payload.settings.theme);
      }
      if (payload.settings.primaryColor) {
        setPrimaryColorState(payload.settings.primaryColor);
        applyThemeColor(payload.settings.primaryColor);
      }
      if (payload.settings.headerBgColor) {
        setHeaderBgColorState(payload.settings.headerBgColor);
        applyHeaderColor(payload.settings.headerBgColor);
      }
      if (typeof payload.settings.highContrast === 'boolean') {
        setHighContrastState(payload.settings.highContrast);
      }
    }

    setTimeout(() => {
      applyingRemoteRef.current = false;
    }, 80);
  };

  // Hidratación inicial desde la Base de Datos Local en disco / IndexedDB (100% sin internet)
  useEffect(() => {
    let active = true;
    readOfflineDB().then((diskDb) => {
      if (!active || !diskDb) return;
      if (diskDb.isAuthenticated) {
        setIsSystemAuthenticated(true);
        try {
          localStorage.setItem(MASTER_SESSION_KEY, '1');
        } catch {}
      }
      if (diskDb.syncChannelId) {
        setSyncChannelId(diskDb.syncChannelId);
        try {
          localStorage.setItem(SYNC_CHANNEL_STORAGE_KEY, diskDb.syncChannelId);
        } catch {}
      }
      if (diskDb.updatedAt > lastUpdatedAtRef.current) {
        applyPayloadToState({
          version: 1,
          updatedAt: diskDb.updatedAt,
          deviceId: CLIENT_INSTANCE_ID,
          products: diskDb.products,
          salesDelta: diskDb.salesDelta,
          customers: diskDb.customers,
          cashShift: diskDb.cashShift,
          settings: diskDb.settings
        });
      }
      if (typeof diskDb.pendingCount === 'number') {
        pendingCountRef.current = diskDb.pendingCount;
        setPendingSyncCount(diskDb.pendingCount);
        if (diskDb.pendingCount > 0 && !navigator.onLine) {
          setSyncStatus('offline');
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Detección reactiva de conexión de red
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const latestStateRef = useRef({ products, sales, customers, cashShift, settings });
  useEffect(() => {
    latestStateRef.current = { products, sales, customers, cashShift, settings };
  }, [products, sales, customers, cashShift, settings]);

  // Motor principal de sincronización con fusión Offline -> Nube
  const syncNow = async () => {
    if (!isSystemAuthenticated || !syncChannelId || isSyncRunningRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false);
      setSyncStatus('offline');
      return;
    }

    isSyncRunningRef.current = true;
    if (pendingCountRef.current > 0) {
      setSyncStatus('syncing');
    }

    try {
      const snap = latestStateRef.current;
      const initialIds = new Set(INITIAL_SALES.map((s) => s.id));
      const currentIds = new Set(snap.sales.map((s) => s.id));
      const added = snap.sales.filter((s) => !initialIds.has(s.id));
      const canceledIds = INITIAL_SALES.filter((s) => !currentIds.has(s.id)).map((s) => s.id);
      const wasReset = snap.sales.length === 0 || canceledIds.length === INITIAL_SALES.length;

      const localPayload: CloudSyncPayload = {
        version: 1,
        updatedAt: lastUpdatedAtRef.current || Date.now(),
        deviceId: CLIENT_INSTANCE_ID,
        products: snap.products,
        salesDelta: {
          mode: 'delta',
          wasReset,
          added,
          canceledIds: wasReset ? [] : canceledIds
        },
        customers: snap.customers,
        cashShift: snap.cashShift,
        settings: snap.settings
      };

      const pullRes = await pullCloudState(syncChannelId);
      if (pullRes.status === 'offline') {
        setIsOnline(false);
        setSyncStatus('offline');
        return;
      }

      setIsOnline(true);

      if (pullRes.status === 'empty') {
        if (pendingCountRef.current > 0 || lastUpdatedAtRef.current > 0) {
          const ok = await pushCloudState(syncChannelId, localPayload);
          if (ok) {
            pendingCountRef.current = 0;
            setPendingSyncCount(0);
            setSyncStatus('synced');
            await writeOfflineDB({
              version: 1,
              updatedAt: localPayload.updatedAt,
              isAuthenticated: true,
              syncChannelId,
              pendingCount: 0,
              pendingSaleIds: [],
              pendingMovementIds: [],
              products: localPayload.products,
              salesDelta: localPayload.salesDelta,
              customers: localPayload.customers,
              cashShift: localPayload.cashShift,
              settings: localPayload.settings
            });
          } else {
            setSyncStatus('offline');
          }
        } else {
          setSyncStatus('synced');
        }
        return;
      }

      // Hay estado en la nube: si tenemos registros locales pendientes, fusionar y subir
      const remote = pullRes.data;
      if (pendingCountRef.current > 0) {
        const merged = mergeOfflineAndCloudState(localPayload, remote, getTodayPrefix());
        const ok = await pushCloudState(syncChannelId, merged);
        if (ok) {
          pendingCountRef.current = 0;
          setPendingSyncCount(0);
          setSyncStatus('synced');
          applyPayloadToState(merged);
          await writeOfflineDB({
            version: 1,
            updatedAt: merged.updatedAt,
            isAuthenticated: true,
            syncChannelId,
            pendingCount: 0,
            pendingSaleIds: [],
            pendingMovementIds: [],
            products: merged.products,
            salesDelta: merged.salesDelta,
            customers: merged.customers,
            cashShift: merged.cashShift,
            settings: merged.settings
          });
        } else {
          setSyncStatus('offline');
        }
      } else if (
        remote.deviceId !== CLIENT_INSTANCE_ID &&
        remote.updatedAt > lastUpdatedAtRef.current
      ) {
        // Sin pendientes locales, pero otro dispositivo subió cambios más recientes
        applyPayloadToState(remote);
        setSyncStatus('synced');
        await writeOfflineDB({
          version: 1,
          updatedAt: remote.updatedAt,
          isAuthenticated: true,
          syncChannelId,
          pendingCount: 0,
          pendingSaleIds: [],
          pendingMovementIds: [],
          products: remote.products,
          salesDelta: remote.salesDelta,
          customers: remote.customers,
          cashShift: remote.cashShift,
          settings: remote.settings
        });
      } else {
        setSyncStatus('synced');
      }
    } finally {
      isSyncRunningRef.current = false;
    }
  };

  // Sincronización periódica y automática cuando regresa el internet o enfocas la ventana
  useEffect(() => {
    if (!isSystemAuthenticated || !syncChannelId) return;

    syncNow();
    const interval = setInterval(() => {
      syncNow();
    }, 10000);

    const onReconnectOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    };
    window.addEventListener('online', onReconnectOrFocus);
    window.addEventListener('focus', onReconnectOrFocus);
    document.addEventListener('visibilitychange', onReconnectOrFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('online', onReconnectOrFocus);
      window.removeEventListener('focus', onReconnectOrFocus);
      document.removeEventListener('visibilitychange', onReconnectOrFocus);
    };
  }, [isSystemAuthenticated, syncChannelId]);

  // Guardado instantáneo en Base de Datos Local del dispositivo + encolado hacia la nube
  useEffect(() => {
    if (!hasMountedSyncRef.current) {
      hasMountedSyncRef.current = true;
      return;
    }
    if (applyingRemoteRef.current) {
      return;
    }

    const nowTs = Date.now();
    lastUpdatedAtRef.current = nowTs;
    try {
      localStorage.setItem(SYNC_UPDATED_AT_KEY, String(nowTs));
    } catch {}

    const nextPending = pendingCountRef.current + 1;
    pendingCountRef.current = nextPending;
    setPendingSyncCount(nextPending);

    const payload = buildCurrentPayload(nowTs);

    // 1. Guardar SIEMPRE primero de forma local en el dispositivo (funciona 100% sin internet)
    writeOfflineDB({
      version: 1,
      updatedAt: nowTs,
      isAuthenticated: isSystemAuthenticated,
      syncChannelId,
      pendingCount: nextPending,
      pendingSaleIds: payload.salesDelta.added.slice(0, 50).map((s) => s.id),
      pendingMovementIds: (payload.cashShift.movements || []).slice(0, 50).map((m) => m.id),
      products: payload.products,
      salesDelta: payload.salesDelta,
      customers: payload.customers,
      cashShift: payload.cashShift,
      settings: payload.settings
    });

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false);
      setSyncStatus('offline');
      return;
    }

    if (!isSystemAuthenticated || !syncChannelId) return;

    // 2. Si hay internet, subir y fusionar tras un breve margen (800ms)
    setSyncStatus('syncing');
    if (pushDebounceRef.current) {
      clearTimeout(pushDebounceRef.current);
    }
    pushDebounceRef.current = setTimeout(() => {
      syncNow();
    }, 800);
  }, [products, sales, customers, cashShift, settings]);

  // Cart Calculations
  const cartSubtotal = cart.reduce((sum, item) => sum + item.total, 0);
  const cartTotalCount = cart.reduce((sum, item) => sum + (item.isBulk ? 1 : item.quantity), 0);

  const addToCart = (
    product: Product,
    quantity: number = 1,
    isBulk: boolean = false,
    bulkAmountInPesos?: number
  ) => {
    if (quantity <= 0) return;

    const liveProduct = products.find((p) => p.id === product.id) || product;
    const maxStock = Number(Math.max(0, liveProduct.stock).toFixed(3));
    const currentProductQty = Number(
      cart
        .filter((item) => item.product.id === product.id)
        .reduce((sum, item) => sum + item.quantity, 0)
        .toFixed(3)
    );
    const remainingStock = Number(Math.max(0, maxStock - currentProductQty).toFixed(3));

    if (remainingStock <= 0) {
      if (settings.soundEnabled) {
        try {
          soundEffects.error();
        } catch {}
      }
      return;
    }

    const isBulkItem = Boolean(liveProduct.isBulk || isBulk || bulkAmountInPesos !== undefined);
    if (!isBulkItem && quantity > remainingStock && remainingStock < 1) {
      if (settings.soundEnabled) {
        try {
          soundEffects.error();
        } catch {}
      }
      return;
    }

    const allowedQty = Number(Math.min(quantity, remainingStock).toFixed(3));
    if (allowedQty <= 0) return;

    if (settings.soundEnabled) {
      try {
        soundEffects.scan();
      } catch {}
    }

    setCart((prev) => {
      const prevProductQty = Number(
        prev
          .filter((item) => item.product.id === product.id)
          .reduce((sum, item) => sum + item.quantity, 0)
          .toFixed(3)
      );
      const safeRemaining = Number(Math.max(0, maxStock - prevProductQty).toFixed(3));
      if (safeRemaining <= 0) return prev;

      const finalQtyToAdd = Number(Math.min(allowedQty, safeRemaining).toFixed(3));
      if (finalQtyToAdd <= 0) return prev;

      if (bulkAmountInPesos !== undefined) {
        const finalPesos =
          finalQtyToAdd < quantity
            ? Number((finalQtyToAdd * liveProduct.salePrice).toFixed(2))
            : Number(bulkAmountInPesos.toFixed(2));
        const newItem: CartItem = {
          id: `ci-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          product: liveProduct,
          quantity: finalQtyToAdd,
          unitPrice: liveProduct.salePrice,
          total: finalPesos,
          isBulk: true,
          bulkAmountInPesos: finalPesos
        };
        return [...prev, newItem];
      }

      const existingIndex = prev.findIndex(
        (item) => item.product.id === product.id && !item.bulkAmountInPesos
      );

      if (existingIndex > -1) {
        const updated = [...prev];
        const currentItem = updated[existingIndex];
        const newQty = Number((currentItem.quantity + finalQtyToAdd).toFixed(3));
        const newTotal = Number((newQty * liveProduct.salePrice).toFixed(2));
        updated[existingIndex] = {
          ...currentItem,
          product: liveProduct,
          quantity: newQty,
          total: newTotal
        };
        return updated;
      } else {
        const itemTotal = Number((finalQtyToAdd * liveProduct.salePrice).toFixed(2));
        const newItem: CartItem = {
          id: `ci-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          product: liveProduct,
          quantity: finalQtyToAdd,
          unitPrice: liveProduct.salePrice,
          total: itemTotal,
          isBulk: liveProduct.isBulk || isBulk
        };
        return [...prev, newItem];
      }
    });
  };

  const updateCartItemQuantity = (id: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(id);
      return;
    }

    const targetItem = cart.find((item) => item.id === id);
    if (!targetItem) return;

    const liveProduct = products.find((p) => p.id === targetItem.product.id) || targetItem.product;
    const otherLinesQty = Number(
      cart
        .filter((item) => item.product.id === targetItem.product.id && item.id !== id)
        .reduce((sum, item) => sum + item.quantity, 0)
        .toFixed(3)
    );
    const maxAllowedForLine = Number(Math.max(0, liveProduct.stock - otherLinesQty).toFixed(3));

    if (maxAllowedForLine <= 0) {
      removeFromCart(id);
      return;
    }

    if (quantity > maxAllowedForLine && targetItem.quantity >= maxAllowedForLine) {
      if (settings.soundEnabled) {
        try {
          soundEffects.error();
        } catch {}
      }
      return;
    }

    const clampedQty = Number(Math.min(quantity, maxAllowedForLine).toFixed(3));

    setCart((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          return {
            ...item,
            product: liveProduct,
            quantity: clampedQty,
            total: Number((clampedQty * item.unitPrice).toFixed(2)),
            bulkAmountInPesos: undefined
          };
        }
        return item;
      })
    );
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const clearCart = () => {
    setCart([]);
  };

  const completeSale = ({
    paymentMethod,
    amountPaid,
    customerId,
    cashier,
    discount = 0
  }: CompleteSaleParams): Sale | null => {
    if (cart.length === 0) return null;

    const effectiveCashier = cashier || currentUser?.name || 'Turno Mañana';
    const total = Math.max(0, cartSubtotal - discount);
    const change = paymentMethod === 'efectivo' ? Number(Math.max(0, amountPaid - total).toFixed(2)) : 0;

    if (paymentMethod === 'efectivo') {
      const shiftCashSales = sales
        .filter((s) => s.date >= cashShift.openedAt && s.paymentMethod === 'efectivo')
        .reduce((sum, s) => sum + s.total, 0);
      const totalEntradas = cashShift.movements
        .filter((m) => m.type === 'entrada')
        .reduce((sum, m) => sum + m.amount, 0);
      const totalSalidas = cashShift.movements
        .filter((m) => m.type === 'salida')
        .reduce((sum, m) => sum + m.amount, 0);
      const availableCashInDrawer = Number(
        Math.max(0, cashShift.initialCash + shiftCashSales + totalEntradas - totalSalidas).toFixed(2)
      );

      if (amountPaid < total || change > availableCashInDrawer) {
        if (settings.soundEnabled) {
          try {
            soundEffects.error();
          } catch {}
        }
        return null;
      }
    }

    const nextFolio = sales.length > 0 ? Math.max(...sales.map((s) => s.folio)) + 1 : 1001;

    let targetCustomerName = undefined;
    if (paymentMethod === 'fiado') {
      if (!customerId) return null;
      const cust = customers.find((c) => c.id === customerId);
      if (!cust) return null;
      const maxAllowedCredit = Math.min(5000, cust.creditLimit > 0 ? cust.creditLimit : 5000);
      if (Number((cust.balance + total).toFixed(2)) > maxAllowedCredit) {
        if (settings.soundEnabled) {
          try {
            soundEffects.error();
          } catch {}
        }
        return null;
      }
      targetCustomerName = cust.name;
    } else if (customerId) {
      const cust = customers.find((c) => c.id === customerId);
      if (cust) {
        targetCustomerName = cust.name;
      }
    }

    const now = new Date();
    const formattedDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const newSale: Sale = {
      id: `sale-${Date.now()}`,
      folio: nextFolio,
      date: formattedDate,
      items: [...cart],
      subtotal: cartSubtotal,
      discount,
      total,
      paymentMethod,
      amountPaid: paymentMethod === 'efectivo' ? amountPaid : total,
      change,
      customerId,
      customerName: targetCustomerName,
      cashier: effectiveCashier
    };

    // 1. Deduct inventory stock
    setProducts((prev) =>
      prev.map((prod) => {
        const cartItemsForProd = cart.filter((ci) => ci.product.id === prod.id);
        if (cartItemsForProd.length === 0) return prod;
        const totalQtySold = cartItemsForProd.reduce((sum, ci) => sum + ci.quantity, 0);
        const newStock = Number(Math.max(0, prod.stock - totalQtySold).toFixed(3));
        return { ...prod, stock: newStock };
      })
    );

    // 2. If 'fiado', charge to customer balance
    if (paymentMethod === 'fiado' && customerId) {
      const summaryItems = cart
        .map((i) => `${i.quantity} ${i.product.unit} ${i.product.name}`)
        .slice(0, 3)
        .join(', ');
      setCustomers((prev) =>
        prev.map((cust) => {
          if (cust.id === customerId) {
            const newBalance = Number((cust.balance + total).toFixed(2));
            const newMovement = {
              id: `mov-${Date.now()}`,
              date: formattedDate,
              type: 'cargo' as const,
              amount: total,
              note: `Ticket #${nextFolio} (${summaryItems}${cart.length > 3 ? '...' : ''})`,
              folio: nextFolio
            };
            return {
              ...cust,
              balance: newBalance,
              history: [newMovement, ...cust.history]
            };
          }
          return cust;
        })
      );
    }

    // 3. Save sale
    setSales((prev) => [newSale, ...prev]);

    if (settings.soundEnabled) {
      soundEffects.cashSuccess();
    }

    setCart([]);
    return newSale;
  };

  const cancelSale = (saleId: string) => {
    const saleToCancel = sales.find((s) => s.id === saleId);
    if (!saleToCancel) return;

    setProducts((prev) =>
      prev.map((prod) => {
        const cartItemsForProd = saleToCancel.items.filter((ci) => ci.product.id === prod.id);
        if (cartItemsForProd.length === 0) return prod;
        const totalQtyRestored = cartItemsForProd.reduce((sum, ci) => sum + ci.quantity, 0);
        return { ...prod, stock: Number((prod.stock + totalQtyRestored).toFixed(3)) };
      })
    );

    if (saleToCancel.paymentMethod === 'fiado' && saleToCancel.customerId) {
      setCustomers((prev) =>
        prev.map((cust) => {
          if (cust.id === saleToCancel.customerId) {
            const newBalance = Math.max(0, Number((cust.balance - saleToCancel.total).toFixed(2)));
            return {
              ...cust,
              balance: newBalance,
              history: [
                {
                  id: `mov-cancel-${Date.now()}`,
                  date: new Date().toLocaleString('es-MX'),
                  type: 'abono',
                  amount: saleToCancel.total,
                  note: `Cancelación de Ticket #${saleToCancel.folio}`
                },
                ...cust.history
              ]
            };
          }
          return cust;
        })
      );
    }

    setSales((prev) => prev.filter((s) => s.id !== saleId));
  };

  const resetSales = (options?: { restoreStock?: boolean; resetShiftSales?: boolean }) => {
    const restoreStock = options?.restoreStock ?? false;
    const resetShiftSales = options?.resetShiftSales ?? false;

    if (restoreStock && sales.length > 0) {
      const qtyByProduct: Record<string, number> = {};
      sales.forEach((sale) => {
        sale.items.forEach((item) => {
          qtyByProduct[item.product.id] = (qtyByProduct[item.product.id] || 0) + item.quantity;
        });
      });

      setProducts((prev) =>
        prev.map((prod) => {
          const toAdd = qtyByProduct[prod.id];
          if (!toAdd) return prod;
          return {
            ...prod,
            stock: Number((prod.stock + toAdd).toFixed(3))
          };
        })
      );
    }

    setSales([]);

    if (resetShiftSales) {
      setCashShift(createFreshDailyCashShift());
    }
  };

  // Inventory CRUD
  const addProduct = (productData: Omit<Product, 'id'>) => {
    const newProd: Product = {
      ...productData,
      id: `prod-${Date.now()}`
    };
    setProducts((prev) => [newProd, ...prev]);
  };

  const updateProduct = (updatedProduct: Product) => {
    setProducts((prev) => prev.map((p) => (p.id === updatedProduct.id ? updatedProduct : p)));
  };

  const deleteProduct = (id: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== id));
    setCart((prev) => prev.filter((c) => c.product.id !== id));
  };

  const adjustStock = (id: string, quantityToAdd: number) => {
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id === id) {
          const newStock = Math.max(0, Number((p.stock + quantityToAdd).toFixed(3)));
          return { ...p, stock: newStock };
        }
        return p;
      })
    );
  };

  const resetAllData = () => {
    setProducts(INITIAL_PRODUCTS);
    setCustomers(INITIAL_CUSTOMERS);
    setSales(INITIAL_SALES);
    setCashShift(createFreshDailyCashShift());
    setSettings(INITIAL_SETTINGS);
    setCart([]);
    localStorage.removeItem(STORAGE_KEYS.PRODUCTS);
    localStorage.removeItem(STORAGE_KEYS.CUSTOMERS);
    localStorage.removeItem(STORAGE_KEYS.SALES);
    localStorage.removeItem(STORAGE_KEYS.SHIFT);
    localStorage.removeItem(STORAGE_KEYS.SETTINGS);
  };

  // Customer Actions
  const addCustomer = (customerData: Omit<Customer, 'id' | 'balance' | 'history'>) => {
    const clampedLimit = Math.min(5000, Math.max(50, Number(customerData.creditLimit) || 500));
    const newCustomer: Customer = {
      ...customerData,
      creditLimit: clampedLimit,
      id: `cust-${Date.now()}`,
      balance: 0,
      history: []
    };
    setCustomers((prev) => [newCustomer, ...prev]);
  };

  const deleteCustomer = (customerId: string) => {
    setCustomers((prev) => prev.filter((c) => c.id !== customerId));
  };

  const addCustomerPayment = (customerId: string, amount: number, note: string) => {
    const now = new Date();
    const formattedDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    setCustomers((prev) =>
      prev.map((cust) => {
        if (cust.id === customerId) {
          const newBalance = Math.max(0, Number((cust.balance - amount).toFixed(2)));
          const movement = {
            id: `mov-${Date.now()}`,
            date: formattedDate,
            type: 'abono' as const,
            amount,
            note: note || 'Abono en efectivo'
          };
          return {
            ...cust,
            balance: newBalance,
            history: [movement, ...cust.history]
          };
        }
        return cust;
      })
    );

    addCashMovement('entrada', amount, `Abono de cliente (${note || 'Cuenta por cobrar'})`);
    if (settings.soundEnabled) {
      soundEffects.cashSuccess();
    }
  };

  const addCashMovement = (type: 'entrada' | 'salida', amount: number, reason: string): boolean => {
    const cleanAmount = Number(amount.toFixed(2));
    if (!cleanAmount || cleanAmount <= 0) return false;

    if (type === 'salida') {
      const shiftCashSales = sales
        .filter((s) => s.date >= cashShift.openedAt && s.paymentMethod === 'efectivo')
        .reduce((sum, s) => sum + s.total, 0);
      const totalEntradas = cashShift.movements
        .filter((m) => m.type === 'entrada')
        .reduce((sum, m) => sum + m.amount, 0);
      const totalSalidas = cashShift.movements
        .filter((m) => m.type === 'salida')
        .reduce((sum, m) => sum + m.amount, 0);
      const availableCash = Number(
        Math.max(0, cashShift.initialCash + shiftCashSales + totalEntradas - totalSalidas).toFixed(2)
      );

      if (cleanAmount > availableCash) {
        if (settings.soundEnabled) {
          try {
            soundEffects.error();
          } catch {}
        }
        return false;
      }
    }

    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const newMovement: CashMovement = {
      id: `mov-${Date.now()}`,
      time,
      type,
      amount: cleanAmount,
      reason
    };
    setCashShift((prev) => ({
      ...prev,
      movements: [newMovement, ...prev.movements]
    }));
    return true;
  };

  const closeShift = (countedCash: number) => {
    const now = new Date();
    const closedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setCashShift((prev) => ({
      ...prev,
      status: 'closed',
      closedAt,
      countedCash
    }));
  };

  const startNewShift = (initialCash: number) => {
    const fresh = createFreshDailyCashShift();
    setCashShift({
      ...fresh,
      initialCash
    });
  };

  const updateSettings = (newSettings: StoreSettings) => {
    if (newSettings.theme && newSettings.theme !== theme) {
      setThemeState(newSettings.theme);
    }
    if (newSettings.primaryColor && newSettings.primaryColor !== primaryColor) {
      setPrimaryColorState(newSettings.primaryColor);
      applyThemeColor(newSettings.primaryColor);
    }
    if (newSettings.headerBgColor && newSettings.headerBgColor !== headerBgColor) {
      setHeaderBgColorState(newSettings.headerBgColor);
      applyHeaderColor(newSettings.headerBgColor);
    }
    if (typeof newSettings.highContrast === 'boolean' && newSettings.highContrast !== highContrast) {
      setHighContrastState(newSettings.highContrast);
    }
    if (newSettings.kioskMode && (activeTab === 'inventario' || activeTab === 'fiados')) {
      setActiveTab('pos');
    }
    setSettings(newSettings);
  };

  const setKioskMode = (enabled: boolean) => {
    if (enabled && (activeTab === 'inventario' || activeTab === 'fiados')) {
      setActiveTab('pos');
    }
    setSettings((prev) => ({
      ...prev,
      kioskMode: enabled
    }));
  };

  const verifyAdminOrKioskPin = (pin: string): boolean => {
    const entered = pin.trim();
    if (!entered) return false;
    if (settings.kioskPin && settings.kioskPin.trim()) {
      return entered === settings.kioskPin.trim();
    }
    const adminUser = users.find((u) => u.role === 'admin');
    if (!adminUser) return false;
    return hashStaffPin(adminUser.id, entered) === adminUser.pinHash;
  };

  // Master System Authentication (SHA-256 verification against MASTER_AUTH_CONFIG)
  const masterLogin = (username: string, password: string) => {
    const uHash = hashMasterUsername(username);
    const pHash = hashMasterPassword(password);

    if (uHash !== MASTER_AUTH_CONFIG.userHash || pHash !== MASTER_AUTH_CONFIG.passHash) {
      return { success: false, error: 'Usuario o contraseña incorrectos.' };
    }

    const channel = hashCloudSyncChannel(username, password);
    setSyncChannelId(channel);
    setIsSystemAuthenticated(true);
    try {
      localStorage.setItem(MASTER_SESSION_KEY, '1');
      sessionStorage.setItem(MASTER_SESSION_KEY, '1');
      localStorage.setItem(SYNC_CHANNEL_STORAGE_KEY, channel);
    } catch {}
    const payload = buildCurrentPayload(Date.now());
    writeOfflineDB({
      version: 1,
      updatedAt: payload.updatedAt,
      isAuthenticated: true,
      syncChannelId: channel,
      pendingCount: pendingCountRef.current,
      pendingSaleIds: payload.salesDelta.added.slice(0, 50).map((s) => s.id),
      pendingMovementIds: (payload.cashShift.movements || []).slice(0, 50).map((m) => m.id),
      products: payload.products,
      salesDelta: payload.salesDelta,
      customers: payload.customers,
      cashShift: payload.cashShift,
      settings: payload.settings
    });
    return { success: true };
  };

  const masterLogout = () => {
    setIsSystemAuthenticated(false);
    try {
      localStorage.removeItem(MASTER_SESSION_KEY);
      sessionStorage.removeItem(MASTER_SESSION_KEY);
    } catch {}
    const payload = buildCurrentPayload(Date.now());
    writeOfflineDB({
      version: 1,
      updatedAt: payload.updatedAt,
      isAuthenticated: false,
      syncChannelId,
      pendingCount: pendingCountRef.current,
      pendingSaleIds: payload.salesDelta.added.slice(0, 50).map((s) => s.id),
      pendingMovementIds: (payload.cashShift.movements || []).slice(0, 50).map((m) => m.id),
      products: payload.products,
      salesDelta: payload.salesDelta,
      customers: payload.customers,
      cashShift: payload.cashShift,
      settings: payload.settings
    });
  };

  // Shift PIN Authentication (SHA-256 verification)
  const login = (usernameOrId: string, pin: string) => {
    const trimmedInput = usernameOrId.trim().toLowerCase();
    const user = users.find(
      (u) =>
        u.id === usernameOrId ||
        u.username.toLowerCase() === trimmedInput ||
        u.name.toLowerCase() === trimmedInput
    );

    if (!user) {
      return { success: false, error: 'Perfil no encontrado.' };
    }

    if (hashStaffPin(user.id, pin) !== user.pinHash) {
      return { success: false, error: 'PIN de acceso incorrecto.' };
    }

    const updatedUser: User = {
      ...user,
      lastLogin: new Date().toISOString().slice(0, 16).replace('T', ' ')
    };
    setCurrentUser(updatedUser);
    try {
      localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(updatedUser));
    } catch {}
    return { success: true };
  };

  const logout = () => {
    masterLogout();
  };

  const switchUser = (userId: string, pin: string) => {
    const target = users.find((u) => u.id === userId);
    if (!target) {
      return { success: false, error: 'Perfil no encontrado.' };
    }
    if (hashStaffPin(target.id, pin) !== target.pinHash) {
      return { success: false, error: 'PIN de acceso incorrecto.' };
    }
    const updatedUser: User = {
      ...target,
      lastLogin: new Date().toISOString().slice(0, 16).replace('T', ' ')
    };
    setCurrentUser(updatedUser);
    try {
      localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(updatedUser));
    } catch {}
    return { success: true };
  };

  return (
    <POSContext.Provider
      value={{
        products,
        setProducts,
        cart,
        sales,
        customers,
        cashShift,
        settings,
        activeTab,
        setActiveTab,
        addToCart,
        updateCartItemQuantity,
        removeFromCart,
        clearCart,
        cartSubtotal,
        cartTotalCount,
        completeSale,
        cancelSale,
        resetSales,
        addProduct,
        updateProduct,
        deleteProduct,
        adjustStock,
        resetAllData,
        addCustomer,
        deleteCustomer,
        addCustomerPayment,
        addCashMovement,
        closeShift,
        startNewShift,
        updateSettings,
        theme,
        toggleTheme,
        setTheme,
        primaryColor,
        setPrimaryColor,
        headerBgColor,
        setHeaderBgColor,
        highContrast,
        toggleHighContrast,
        setKioskMode,
        verifyAdminOrKioskPin,
        isSystemAuthenticated,
        masterLogin,
        masterLogout,
        currentUser,
        users,
        login,
        logout,
        switchUser,
        isAuthModalOpen,
        setIsAuthModalOpen,
        authModalMode,
        setAuthModalMode,
        isOnline,
        pendingSyncCount,
        syncStatus,
        syncNow
      }}
    >
      {children}
    </POSContext.Provider>
  );
};

export const usePOS = () => {
  const context = useContext(POSContext);
  if (!context) {
    throw new Error('usePOS must be used within a POSProvider');
  }
  return context;
};
