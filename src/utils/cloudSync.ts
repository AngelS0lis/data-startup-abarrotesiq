import { CashMovement, CashShift, Customer, CustomerTransaction, Product, Sale, StoreSettings } from '../types';
import { SalesDeltaRecord } from './offlineDb';

export interface CloudSyncPayload {
  version: 1;
  updatedAt: number;
  deviceId: string;
  products: Product[];
  salesDelta: SalesDeltaRecord;
  customers: Customer[];
  cashShift: CashShift;
  settings: StoreSettings;
}

const S3_BUCKET_REST_BASE = 'https://abarrotes-iq.s3.us-east-1.amazonaws.com';

export const SYNC_CHANNEL_STORAGE_KEY = 'pos_abarrotes_sync_channel_v1';
export const SYNC_UPDATED_AT_KEY = 'pos_abarrotes_sync_updated_at_v1';

export const CLIENT_INSTANCE_ID =
  'dev_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);

export function getSyncUrl(channelId: string): string {
  return `${S3_BUCKET_REST_BASE}/sync/${channelId}.json`;
}

export async function pullCloudState(
  channelId: string
): Promise<{ status: 'ok'; data: CloudSyncPayload } | { status: 'empty' } | { status: 'offline' }> {
  if (!channelId || typeof fetch === 'undefined') return { status: 'offline' };
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${getSyncUrl(channelId)}?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (res.status === 404 || res.status === 403) {
      // El objeto aún no ha sido creado por primera vez, pero sí hay internet hacia S3
      return { status: 'empty' };
    }
    if (!res.ok) {
      return { status: 'offline' };
    }
    const data = (await res.json()) as CloudSyncPayload;
    if (!data || typeof data.updatedAt !== 'number' || !Array.isArray(data.products)) {
      return { status: 'empty' };
    }
    return { status: 'ok', data };
  } catch {
    return { status: 'offline' };
  }
}

export async function pushCloudState(
  channelId: string,
  payload: CloudSyncPayload
): Promise<boolean> {
  if (!channelId || typeof fetch === 'undefined') return false;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(getSyncUrl(channelId), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    clearTimeout(timeout);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Fusiona de manera segura los registros guardados localmente sin internet
 * con los registros existentes en la nube, sin perder tickets, pagos a proveedores ni fiados.
 */
export function mergeOfflineAndCloudState(
  local: CloudSyncPayload,
  remote: CloudSyncPayload,
  todayPrefix: string
): CloudSyncPayload {
  const localIsNewer = local.updatedAt >= remote.updatedAt;

  // 1. Fusionar tickets de venta por ID único (ninguna venta hecha offline se pierde jamás)
  const wasReset = localIsNewer ? local.salesDelta.wasReset : remote.salesDelta.wasReset;
  const canceledSet = new Set<string>([
    ...(local.salesDelta.canceledIds || []),
    ...(remote.salesDelta.canceledIds || [])
  ]);

  const localSaleIds = new Set((local.salesDelta.added || []).map((s) => s.id));
  const remoteOnlySales = (remote.salesDelta.added || []).filter(
    (s) => !localSaleIds.has(s.id) && !canceledSet.has(s.id)
  );

  const salesById = new Map<string, Sale>();
  for (const s of remote.salesDelta.added || []) {
    if (!canceledSet.has(s.id)) salesById.set(s.id, s);
  }
  for (const s of local.salesDelta.added || []) {
    if (!canceledSet.has(s.id)) salesById.set(s.id, s);
  }
  const mergedAddedSales = Array.from(salesById.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  // 2. Fusionar catálogo de productos y descontar inventario de ventas remotas nuevas
  const primaryProducts = localIsNewer ? local.products : remote.products;
  const secondaryProducts = localIsNewer ? remote.products : local.products;
  const prodMap = new Map<string, Product>();
  for (const p of secondaryProducts) {
    prodMap.set(p.id, { ...p });
  }
  for (const p of primaryProducts) {
    prodMap.set(p.id, { ...p });
  }

  // Si nosotros ganamos en catálogo pero había ventas remotas que aún no teníamos, ajustar stock
  if (localIsNewer && remoteOnlySales.length > 0) {
    for (const sale of remoteOnlySales) {
      for (const item of sale.items || []) {
        const existing = prodMap.get(item.product.id);
        if (existing) {
          existing.stock = Math.max(0, Number((existing.stock - item.quantity).toFixed(3)));
        }
      }
    }
  }
  const mergedProducts = Array.from(prodMap.values());

  // 3. Fusionar movimientos de caja (pagos a proveedores / entradas) del día de hoy por ID único
  const localIsToday = Boolean(local.cashShift?.openedAt?.startsWith(todayPrefix));
  const remoteIsToday = Boolean(remote.cashShift?.openedAt?.startsWith(todayPrefix));

  let mergedShift: CashShift = localIsNewer ? local.cashShift : remote.cashShift;
  if (localIsToday && remoteIsToday) {
    const movMap = new Map<string, CashMovement>();
    for (const m of remote.cashShift.movements || []) {
      movMap.set(m.id, m);
    }
    for (const m of local.cashShift.movements || []) {
      movMap.set(m.id, m);
    }
    const mergedMovements = Array.from(movMap.values()).sort((a, b) =>
      b.time.localeCompare(a.time)
    );
    const baseShift = localIsNewer ? local.cashShift : remote.cashShift;
    mergedShift = {
      ...baseShift,
      movements: mergedMovements
    };
  } else if (localIsToday) {
    mergedShift = local.cashShift;
  } else if (remoteIsToday) {
    mergedShift = remote.cashShift;
  }

  // 4. Fusionar clientes y sus cargos/abonos de fiado por ID de transacción
  const custMap = new Map<string, Customer>();
  const baseCustomers = localIsNewer ? remote.customers : local.customers;
  const topCustomers = localIsNewer ? local.customers : remote.customers;

  for (const c of baseCustomers || []) {
    custMap.set(c.id, { ...c, history: [...(c.history || [])] });
  }
  for (const c of topCustomers || []) {
    const prev = custMap.get(c.id);
    if (!prev) {
      custMap.set(c.id, { ...c, history: [...(c.history || [])] });
    } else {
      const txMap = new Map<string, CustomerTransaction>();
      for (const tx of prev.history || []) txMap.set(tx.id, tx);
      for (const tx of c.history || []) txMap.set(tx.id, tx);
      const mergedHistory = Array.from(txMap.values()).sort((a, b) =>
        b.date.localeCompare(a.date)
      );
      // Si se fusionaron transacciones distintas de ambos lados, ajustar diferencia
      const prevTxIds = new Set((c.history || []).map((t) => t.id));
      let extraDelta = 0;
      for (const tx of prev.history || []) {
        if (!prevTxIds.has(tx.id)) {
          extraDelta += tx.type === 'cargo' ? tx.amount : -tx.amount;
        }
      }
      custMap.set(c.id, {
        ...c,
        balance: Math.max(0, Number((c.balance + extraDelta).toFixed(2))),
        history: mergedHistory
      });
    }
  }

  return {
    version: 1,
    updatedAt: Math.max(Date.now(), local.updatedAt, remote.updatedAt),
    deviceId: CLIENT_INSTANCE_ID,
    products: mergedProducts,
    salesDelta: {
      mode: 'delta',
      wasReset,
      added: mergedAddedSales,
      canceledIds: wasReset ? [] : Array.from(canceledSet)
    },
    customers: Array.from(custMap.values()),
    cashShift: mergedShift,
    settings: localIsNewer ? local.settings : remote.settings
  };
}
