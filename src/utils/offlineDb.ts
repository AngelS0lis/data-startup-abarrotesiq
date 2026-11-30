import { CashShift, Customer, Product, Sale, StoreSettings } from '../types';

export interface SalesDeltaRecord {
  mode: 'delta';
  wasReset: boolean;
  added: Sale[];
  canceledIds: string[];
}

export interface LocalPOSDatabase {
  version: 1;
  updatedAt: number;
  isAuthenticated?: boolean;
  syncChannelId?: string;
  pendingCount: number;
  pendingSaleIds: string[];
  pendingMovementIds: string[];
  products: Product[];
  salesDelta: SalesDeltaRecord;
  customers: Customer[];
  cashShift: CashShift;
  settings: StoreSettings;
}

declare global {
  interface Window {
    abarrotesNative?: {
      isNativeDesktop?: boolean;
      readLocalDB?: () => LocalPOSDatabase | null;
      writeLocalDB?: (data: LocalPOSDatabase) => boolean;
    };
  }
}

const IDB_NAME = 'AbarrotesIQ_OfflineDB_v1';
const IDB_STORE = 'pos_state';
const IDB_KEY = 'main_snapshot';
const PENDING_META_KEY = 'pos_abarrotes_pending_meta_v1';

export interface PendingSyncMeta {
  pendingCount: number;
  pendingSaleIds: string[];
  pendingMovementIds: string[];
}

export function loadPendingMetaSync(): PendingSyncMeta {
  try {
    if (window.abarrotesNative?.readLocalDB) {
      const nativeData = window.abarrotesNative.readLocalDB();
      if (nativeData) {
        return {
          pendingCount: nativeData.pendingCount || 0,
          pendingSaleIds: nativeData.pendingSaleIds || [],
          pendingMovementIds: nativeData.pendingMovementIds || []
        };
      }
    }
    const raw = localStorage.getItem(PENDING_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        pendingCount: Number(parsed.pendingCount) || 0,
        pendingSaleIds: Array.isArray(parsed.pendingSaleIds) ? parsed.pendingSaleIds : [],
        pendingMovementIds: Array.isArray(parsed.pendingMovementIds) ? parsed.pendingMovementIds : []
      };
    }
  } catch {}
  return { pendingCount: 0, pendingSaleIds: [], pendingMovementIds: [] };
}

export function savePendingMetaSync(meta: PendingSyncMeta): void {
  try {
    localStorage.setItem(PENDING_META_KEY, JSON.stringify(meta));
  } catch {}
}

export function readNativeDesktopDBSync(): LocalPOSDatabase | null {
  try {
    if (typeof window !== 'undefined' && window.abarrotesNative?.readLocalDB) {
      return window.abarrotesNative.readLocalDB();
    }
  } catch {}
  return null;
}

function openIndexedDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof window === 'undefined' || !window.indexedDB) {
        resolve(null);
        return;
      }
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function isNativeLocalhostDesktop(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    return (
      window.location.hostname === 'abarrotesiq.app' ||
      (window.location.hostname === '127.0.0.1' && window.location.port === '45190')
    );
  } catch {
    return false;
  }
}

export async function readOfflineDB(): Promise<LocalPOSDatabase | null> {
  // 1a. Si corre en el ejecutable nativo Windows (Electron IPC), leer archivo físico
  const nativeCopy = readNativeDesktopDBSync();
  if (nativeCopy && Array.isArray(nativeCopy.products)) {
    return nativeCopy;
  }

  // 1b. Si corre en el ejecutable nativo Windows (motor local en disco duro), leer de /__native_db__
  if (isNativeLocalhostDesktop()) {
    try {
      const res = await fetch('/__native_db__', { cache: 'no-store' });
      if (res.ok) {
        const diskData = (await res.json()) as LocalPOSDatabase;
        if (diskData && Array.isArray(diskData.products)) {
          return diskData;
        }
      }
    } catch {}
  }

  // 2. En Android (.apk) y Web PWA, leer de IndexedDB persistente en el dispositivo
  const db = await openIndexedDB();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        db.close();
        const res = req.result as LocalPOSDatabase | undefined;
        resolve(res && Array.isArray(res.products) ? res : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function writeOfflineDB(snapshot: LocalPOSDatabase): Promise<void> {
  savePendingMetaSync({
    pendingCount: snapshot.pendingCount,
    pendingSaleIds: snapshot.pendingSaleIds,
    pendingMovementIds: snapshot.pendingMovementIds
  });

  // 1a. Guardar en disco duro local si corre en Windows Nativo (Electron IPC)
  try {
    if (typeof window !== 'undefined' && window.abarrotesNative?.writeLocalDB) {
      window.abarrotesNative.writeLocalDB(snapshot);
    }
  } catch {}

  // 1b. Guardar en archivo físico en disco duro (%LOCALAPPDATA%\AbarrotesIQ\base_local_pos.json) en Windows .exe
  if (isNativeLocalhostDesktop()) {
    try {
      await fetch('/__native_db__', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshot)
      });
    } catch {}
  }

  // 2. Guardar también en IndexedDB persistente (Android .apk / Web / respaldo)
  const db = await openIndexedDB();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(snapshot, IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
