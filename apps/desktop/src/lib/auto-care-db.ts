import { getDatabase, getCurrentTenantId } from './db';
import { getDeviceId } from './device';
import { stockMovementRepo } from './stock-movements';
import { supabase, isSupabaseConfigured } from './supabase';
import { safeUUID } from './uuid';
import type { Vehicle, AutoCareService, ServiceJob, ServiceJobItem, AutoCareInvoice } from '@genx/types/domain/auto-care';

// ─── Schema Initialisation ────────────────────────────────────────────────────
export async function initializeAutoCareSchema(): Promise<void> {
  const db = await getDatabase();

  await db.execute(`CREATE TABLE IF NOT EXISTS vehicles (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    customer_id TEXT,
    customer_name TEXT,
    make TEXT NOT NULL,
    model TEXT NOT NULL,
    year INTEGER NOT NULL,
    license_plate TEXT NOT NULL,
    vin TEXT,
    color TEXT,
    mileage INTEGER,
    notes TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS auto_care_services (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    labor_rate REAL NOT NULL DEFAULT 80,
    estimated_hours REAL NOT NULL DEFAULT 1,
    category TEXT NOT NULL DEFAULT 'general',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS service_jobs (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    job_number TEXT NOT NULL UNIQUE,
    customer_id TEXT,
    customer_name TEXT NOT NULL,
    vehicle_id TEXT,
    vehicle_summary TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    priority TEXT NOT NULL DEFAULT 'normal',
    mechanic_id TEXT,
    mechanic_name TEXT,
    estimated_hours REAL,
    actual_hours REAL,
    notes TEXT,
    started_at INTEGER,
    completed_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS service_job_items (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'part',
    product_id TEXT,
    service_id TEXT,
    name TEXT NOT NULL,
    sku TEXT,
    quantity REAL NOT NULL DEFAULT 1,
    unit_price REAL NOT NULL,
    discount REAL NOT NULL DEFAULT 0,
    tax REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (job_id) REFERENCES service_jobs(id)
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS auto_care_invoices (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    invoice_number TEXT NOT NULL UNIQUE,
    job_id TEXT,
    job_number TEXT,
    customer_id TEXT,
    customer_name TEXT NOT NULL,
    vehicle_summary TEXT,
    items TEXT NOT NULL DEFAULT '[]',
    subtotal REAL NOT NULL,
    discount REAL NOT NULL DEFAULT 0,
    tax REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL,
    payment_method TEXT NOT NULL DEFAULT 'cash',
    status TEXT NOT NULL DEFAULT 'paid',
    notes TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);

  // ── POS Orders table ──────────────────────────────────────────────────────
  await db.execute(`CREATE TABLE IF NOT EXISTS pos_orders (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    order_number INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'ONGOING',
    customer_name TEXT,
    customer_id TEXT,
    vehicle_plate_number TEXT,
    vehicle_make_model TEXT,
    vehicle_mileage TEXT,
    payment_method TEXT,
    subtotal REAL NOT NULL DEFAULT 0,
    tax REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    paid_amount REAL,
    items TEXT NOT NULL DEFAULT '[]',
    notes TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);

  try {
    await db.execute(`ALTER TABLE pos_orders ADD COLUMN vehicle_plate_number TEXT`);
  } catch {}
  try {
    await db.execute(`ALTER TABLE pos_orders ADD COLUMN vehicle_make_model TEXT`);
  } catch {}
  try {
    await db.execute(`ALTER TABLE pos_orders ADD COLUMN vehicle_mileage TEXT`);
  } catch {}
  try {
    await db.execute(`ALTER TABLE pos_orders ADD COLUMN customer_phone TEXT`);
  } catch {}
  try {
    await db.execute(`ALTER TABLE vehicles ADD COLUMN phone TEXT`);
  } catch {}

  await db.execute(`CREATE INDEX IF NOT EXISTS idx_pos_orders_tenant ON pos_orders(tenant_id, status)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_pos_orders_number ON pos_orders(tenant_id, order_number)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_jobs_tenant ON service_jobs(tenant_id, status)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_jobs_number ON service_jobs(job_number)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_vehicles_tenant ON vehicles(tenant_id)`);

  // Safe additive backfill: copy phone from previous orders / customer data where vehicle.phone is missing
  void backfillVehiclePhoneFromOrders().catch((err) =>
    console.warn('[db] auto-care vehicle phone backfill skipped:', err)
  );
}

// ─── Normalization & Sanitization Helpers ──────────────────────────────────────

export function normalizePlate(plate: unknown): string {
  return String(plate || '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-_./]+/g, '')
    .replace(/[^A-Z0-9]/g, '');
}

export function normalizePhoneDigits(phone: unknown): string {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (digits.length < 7) return '';
  return digits.slice(-10);
}

export function looksLikePhoneNumber(val: unknown): boolean {
  const s = String(val || '').trim();
  if (!s) return false;
  return /^0\d{2,3}[-\s]?\d{6,8}$/.test(s) || /^\+?\d{10,13}$/.test(s.replace(/[\s-]/g, ''));
}

export function isShadowPhoneVehicle(v: { licensePlate?: string; make?: string; model?: string }): boolean {
  return (
    String(v.model || '').trim() === 'Vehicle' &&
    looksLikePhoneNumber(v.licensePlate) &&
    normalizePlate(v.make).length >= 3
  );
}

function parseJsonSafe(raw: unknown): any {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// ─── Mappers ─────────────────────────────────────────────────────────────────

function mapJob(r: any): ServiceJob {
  if (!r) return {} as ServiceJob;
  return {
    id: String(r.id || ''),
    tenantId: String(r.tenant_id ?? r.tenantId ?? ''),
    jobNumber: String(r.job_number ?? r.jobNumber ?? ''),
    customerId: r.customer_id ?? r.customerId ?? undefined,
    customerName: String(r.customer_name ?? r.customerName ?? ''),
    vehicleId: r.vehicle_id ?? r.vehicleId ?? undefined,
    vehicleSummary: String(r.vehicle_summary ?? r.vehicleSummary ?? ''),
    status: (r.status || 'pending') as ServiceJob['status'],
    priority: (r.priority || 'normal') as ServiceJob['priority'],
    mechanicId: r.mechanic_id ?? r.mechanicId ?? undefined,
    mechanicName: r.mechanic_name ?? r.mechanicName ?? undefined,
    estimatedHours: (r.estimated_hours ?? r.estimatedHours) != null ? Number(r.estimated_hours ?? r.estimatedHours) : undefined,
    actualHours: (r.actual_hours ?? r.actualHours) != null ? Number(r.actual_hours ?? r.actualHours) : undefined,
    notes: r.notes || undefined,
    startedAt: (r.started_at ?? r.startedAt) ? Number(r.started_at ?? r.startedAt) : undefined,
    completedAt: (r.completed_at ?? r.completedAt) ? Number(r.completed_at ?? r.completedAt) : undefined,
    createdAt: Number(r.created_at ?? r.createdAt ?? Date.now()),
    updatedAt: Number(r.updated_at ?? r.updatedAt ?? Date.now()),
  };
}

function mapService(r: any): AutoCareService {
  return {
    id: String(r.id || ''),
    tenantId: String(r.tenant_id ?? r.tenantId ?? ''),
    name: String(r.name || ''),
    description: r.description || undefined,
    laborRate: Number(r.labor_rate ?? r.laborRate ?? 80),
    estimatedHours: Number(r.estimated_hours ?? r.estimatedHours ?? 1),
    category: (r.category || 'general') as AutoCareService['category'],
    isActive: Boolean(r.is_active ?? r.isActive ?? 1),
    createdAt: Number(r.created_at ?? r.createdAt ?? Date.now()),
    updatedAt: Number(r.updated_at ?? r.updatedAt ?? Date.now()),
  };
}

function mapVehicle(r: any): Vehicle {
  let customerName = r.customer_name ?? r.customerName ?? undefined;
  let mileage = (r.mileage != null && r.mileage !== '') ? Number(r.mileage) : undefined;
  let notesStr = r.notes || undefined;
  let phone = r.phone ?? r.customer_phone ?? r.customerPhone ?? undefined;

  if (r.notes) {
    try {
      const parsed = typeof r.notes === 'string' ? JSON.parse(r.notes) : r.notes;
      if (parsed && typeof parsed === 'object') {
        if (!customerName && parsed.customerName) customerName = parsed.customerName;
        if (!phone && (parsed.phone || parsed.customerPhone)) phone = parsed.phone || parsed.customerPhone;
        if (mileage == null && parsed.mileage != null) mileage = Number(parsed.mileage);
        if (parsed.notes !== undefined) notesStr = parsed.notes || undefined;
      }
    } catch {
      // notes is plain text
    }
  }

  const cleanPhone = phone ? String(phone).trim() : undefined;

  return {
    id: String(r.id || ''),
    tenantId: String(r.tenant_id ?? r.tenantId ?? ''),
    customerId: r.customer_id ?? r.customerId ?? undefined,
    customerName,
    phone: cleanPhone,
    customerPhone: cleanPhone,
    make: String(r.make || ''),
    model: String(r.model || ''),
    year: Number(r.year || 0),
    licensePlate: String(r.license_plate ?? r.licensePlate ?? ''),
    vin: r.vin || undefined,
    color: r.color || undefined,
    mileage,
    notes: notesStr,
    createdAt: Number(r.created_at ?? r.createdAt ?? Date.now()),
    updatedAt: Number(r.updated_at ?? r.updatedAt ?? Date.now()),
  };
}

function mapInvoice(r: any): AutoCareInvoice {
  let items: any[] = [];
  try {
    items = typeof r.items === 'string' ? JSON.parse(r.items || '[]') : (r.items || []);
  } catch {
    items = [];
  }
  return {
    id: String(r.id || ''),
    tenantId: String(r.tenant_id ?? r.tenantId ?? ''),
    invoiceNumber: String(r.invoice_number ?? r.invoiceNumber ?? ''),
    jobId: r.job_id ?? r.jobId ?? undefined,
    jobNumber: r.job_number ?? r.jobNumber ?? undefined,
    customerId: r.customer_id ?? r.customerId ?? undefined,
    customerName: String(r.customer_name ?? r.customerName ?? ''),
    vehicleSummary: r.vehicle_summary ?? r.vehicleSummary ?? undefined,
    items,
    subtotal: Number(r.subtotal || 0),
    discount: Number(r.discount || 0),
    tax: Number(r.tax || 0),
    total: Number(r.total || 0),
    paymentMethod: r.payment_method ?? r.paymentMethod ?? 'cash',
    status: (r.status || 'paid') as AutoCareInvoice['status'],
    notes: r.notes || undefined,
    createdAt: Number(r.created_at ?? r.createdAt ?? Date.now()),
    updatedAt: Number(r.updated_at ?? r.updatedAt ?? Date.now()),
  };
}

// ─── POS Order Types & Repository ─────────────────────────────────────────────

export interface POSOrderItem {
  id: string | number;
  name: string;
  price: number;
  quantity: number;
  type: 'product' | 'service';
  category?: string;
  trackInventory?: boolean;
}

export interface POSOrder {
  id: string;
  tenantId: string;
  orderNumber: number;
  status: 'ONGOING' | 'PAID' | 'CANCELLED';
  customerName?: string;
  customerPhone?: string;
  phone?: string;
  customerId?: string;
  vehicleId?: string;
  vehiclePlateNumber?: string;
  vehicleMakeModel?: string;
  vehicleMileage?: string | number;
  paymentMethod?: string;
  subtotal: number;
  tax: number;
  total: number;
  paidAmount?: number;
  items: POSOrderItem[];
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export function sanitizePOSOrder(o: any): POSOrder {
  const rawStatus = String(o?.status || 'ONGOING').toUpperCase();
  const status: POSOrder['status'] =
    rawStatus === 'COMPLETED' || rawStatus === 'PAID'
      ? 'PAID'
      : rawStatus === 'CANCELLED'
      ? 'CANCELLED'
      : 'ONGOING';

  const rawItems = Array.isArray(o?.items) ? o.items : [];
  const items: POSOrderItem[] = rawItems
    .filter((it: any) => it && typeof it === 'object')
    .map((it: any, idx: number) => ({
      id: it.id ?? idx,
      name: String(it.name || 'Item'),
      price: Number.isFinite(Number(it.price ?? it.unitPrice)) ? Number(it.price ?? it.unitPrice) : 0,
      quantity: Number.isFinite(Number(it.quantity)) && Number(it.quantity) > 0 ? Number(it.quantity) : 1,
      type: it.type === 'service' ? 'service' : 'product',
      category: it.category,
      trackInventory: it.trackInventory,
    }));

  const subtotal = Number.isFinite(Number(o?.subtotal)) ? Number(o.subtotal) : 0;
  const tax = Number.isFinite(Number(o?.tax)) ? Number(o.tax) : 0;
  const total = Number.isFinite(Number(o?.total)) ? Number(o.total) : 0;
  const createdAtRaw = Number(o?.createdAt);
  const updatedAtRaw = Number(o?.updatedAt);
  const createdAt = Number.isFinite(createdAtRaw) && createdAtRaw > 0 ? createdAtRaw : Date.now();
  const updatedAt = Number.isFinite(updatedAtRaw) && updatedAtRaw > 0 ? updatedAtRaw : createdAt;

  return {
    id: String(o?.id || ''),
    tenantId: String(o?.tenantId || ''),
    orderNumber: Number.isFinite(Number(o?.orderNumber)) && Number(o.orderNumber) > 0 ? Number(o.orderNumber) : 1,
    status,
    customerName: o?.customerName ? String(o.customerName) : undefined,
    customerPhone: o?.customerPhone ? String(o.customerPhone) : undefined,
    phone: o?.phone ? String(o.phone) : o?.customerPhone ? String(o.customerPhone) : undefined,
    customerId: o?.customerId ? String(o.customerId) : undefined,
    vehicleId: o?.vehicleId ? String(o.vehicleId) : undefined,
    vehiclePlateNumber: o?.vehiclePlateNumber ? String(o.vehiclePlateNumber) : undefined,
    vehicleMakeModel: o?.vehicleMakeModel ? String(o.vehicleMakeModel) : undefined,
    vehicleMileage: o?.vehicleMileage,
    paymentMethod: o?.paymentMethod ? String(o.paymentMethod) : undefined,
    subtotal,
    tax,
    total,
    paidAmount:
      o?.paidAmount != null && Number.isFinite(Number(o.paidAmount))
        ? Number(o.paidAmount)
        : status === 'PAID'
        ? total
        : undefined,
    items,
    notes: typeof o?.notes === 'string' ? o.notes : undefined,
    createdAt,
    updatedAt,
  };
}

function mapPOSOrder(r: any): POSOrder {
  let items: POSOrderItem[] = [];
  try {
    const parsedItems = typeof r.items === 'string' ? JSON.parse(r.items || '[]') : r.items;
    items = Array.isArray(parsedItems) ? parsedItems : [];
  } catch {
    items = [];
  }

  // Fallback: If items is empty or vehicle info is stored in notes / vehicle_info JSON
  let notesStr = typeof r.notes === 'string' ? r.notes : undefined;
  const vehicleInfoObj = parseJsonSafe(r.vehicle_info ?? r.vehicleInfo);
  let vehicleFromNotes: any = vehicleInfoObj || null;
  let phoneFromNotes: string | undefined = undefined;
  if (r.notes) {
    const parsedNotes = parseJsonSafe(r.notes);
    if (Array.isArray(parsedNotes)) {
      // Recover if a shifted mock row placed the items array into notes
      if (items.length === 0) items = parsedNotes;
      notesStr = undefined;
    } else if (parsedNotes && typeof parsedNotes === 'object') {
      if (Array.isArray(parsedNotes.items) && items.length === 0) {
        items = parsedNotes.items;
      }
      if (parsedNotes.vehicle) {
        vehicleFromNotes = parsedNotes.vehicle;
      }
      if (parsedNotes.customerPhone || parsedNotes.phone || parsedNotes.vehicle?.phone) {
        phoneFromNotes = parsedNotes.customerPhone || parsedNotes.phone || parsedNotes.vehicle?.phone;
      }
      if (parsedNotes.notes !== undefined) {
        notesStr = parsedNotes.notes || undefined;
      }
    }
  }

  // Normalize status so COMPLETED, completed, PAID, and paid are all treated uniformly
  const rawStatus = String(r.status || 'ONGOING').toUpperCase();
  const normalizedStatus: POSOrder['status'] =
    rawStatus === 'COMPLETED' || rawStatus === 'PAID'
      ? 'PAID'
      : rawStatus === 'CANCELLED'
      ? 'CANCELLED'
      : 'ONGOING';

  const rawTotal = Number(r.total ?? 0);
  const total = Number.isFinite(rawTotal) ? rawTotal : 0;
  const paidRaw = r.paid_amount ?? r.paidAmount;
  const paidAmount =
    paidRaw != null && Number.isFinite(Number(paidRaw))
      ? Number(paidRaw)
      : normalizedStatus === 'PAID'
      ? total
      : undefined;

  const vehiclePlateNumber =
    r.vehicle_plate_number ??
    r.vehiclePlateNumber ??
    vehicleFromNotes?.plateNumber ??
    vehicleFromNotes?.regNo ??
    undefined;

  const vehicleMakeModel =
    r.vehicle_make_model ??
    r.vehicleMakeModel ??
    vehicleFromNotes?.makeModel ??
    (vehicleFromNotes && (vehicleFromNotes.make || vehicleFromNotes.model)
      ? `${vehicleFromNotes.make || ''} ${vehicleFromNotes.model || ''}`.trim()
      : undefined) ??
    undefined;

  const vehicleMileage =
    r.vehicle_mileage ??
    r.vehicleMileage ??
    vehicleFromNotes?.mileage ??
    undefined;

  const customerPhoneRaw =
    r.customer_phone ??
    r.customerPhone ??
    r.phone ??
    phoneFromNotes ??
    vehicleFromNotes?.phone ??
    vehicleFromNotes?.customerPhone ??
    undefined;
  const customerPhone = customerPhoneRaw ? String(customerPhoneRaw).trim() : undefined;

  return sanitizePOSOrder({
    id: String(r.id),
    tenantId: String(r.tenant_id ?? r.tenantId),
    orderNumber: Number(r.order_number ?? r.orderNumber) || 1,
    status: normalizedStatus,
    customerName: r.customer_name ?? r.customerName ?? undefined,
    customerPhone,
    phone: customerPhone,
    customerId: r.customer_id ?? r.customerId ?? undefined,
    vehicleId: r.vehicle_id ?? r.vehicleId ?? undefined,
    vehiclePlateNumber,
    vehicleMakeModel,
    vehicleMileage,
    paymentMethod: r.payment_method ?? r.paymentMethod ?? undefined,
    subtotal: Number(r.subtotal || 0),
    tax: Number(r.tax || 0),
    total,
    paidAmount,
    items,
    notes: notesStr,
    createdAt: Number(r.created_at ?? r.createdAt ?? Date.now()),
    updatedAt: Number(r.updated_at ?? r.updatedAt ?? Date.now()),
  });
}

/**
 * Auto-correct duplicate or corrupted order numbers:
 * Sorts distinct orders chronologically by createdAt and guarantees
 * each order has a strictly unique, sequential orderNumber.
 */
function deduplicateAndSequenceOrderNumbers(orders: POSOrder[], tenantId: string): POSOrder[] {
  if (!orders || orders.length === 0 || !tenantId) return [];

  // Strictly filter out any orders that do not belong to this tenant
  const forTenant = orders.filter((o) => o.tenantId === tenantId);
  if (forTenant.length === 0) return [];

  // Sort chronologically ascending
  const chronological = [...forTenant].sort((a, b) => a.createdAt - b.createdAt);

  const usedNumbers = new Set<number>();
  let hasChanges = false;
  let currentMax = 0;

  // Scan existing unique numbers to preserve where possible
  for (const o of chronological) {
    if (o.orderNumber > currentMax) {
      currentMax = o.orderNumber;
    }
  }

  // Second pass: ensure uniqueness and positive sequential integers
  for (const o of chronological) {
    if (!o.orderNumber || o.orderNumber <= 0 || usedNumbers.has(o.orderNumber)) {
      currentMax += 1;
      o.orderNumber = currentMax;
      hasChanges = true;
    }
    usedNumbers.add(o.orderNumber);
  }

  if (hasChanges) {
    try {
      if (typeof window !== 'undefined') {
        const sortedDesc = [...chronological].sort((a, b) => b.createdAt - a.createdAt);
        localStorage.setItem(`genx:pos_orders_cache:${tenantId}`, JSON.stringify(sortedDesc.slice(0, 150)));
      }
    } catch {}

    void (async () => {
      try {
        const db = await getDatabase();
        for (const o of chronological) {
          await db.execute(
            'UPDATE pos_orders SET order_number = ? WHERE id = ? AND tenant_id = ?',
            [o.orderNumber, o.id, tenantId]
          ).catch(() => {});

          if (isSupabaseConfigured()) {
            try {
              await supabase
                .from('pos_orders')
                .update({ order_number: o.orderNumber })
                .eq('id', o.id)
                .eq('tenant_id', tenantId);
            } catch {}
          }
        }
      } catch (err) {
        console.warn('[db] Error syncing re-sequenced order numbers:', err);
      }
    })();
  }

  return chronological.sort((a, b) => b.createdAt - a.createdAt);
}

function notifyPosOrdersUpdated(tenantId: string, order?: POSOrder) {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('genx:pos-orders-updated', { detail: { tenantId, order } }));
    }
  } catch {}
}

async function fetchAllFromSupabase(
  table: string,
  tenantId: string,
  orderByCol = 'created_at',
  ascending = false,
  selectCols = '*'
): Promise<{ data: any[] | null; error: any }> {
  const all: any[] = [];
  let offset = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select(selectCols)
      .eq('tenant_id', tenantId)
      .order(orderByCol, { ascending })
      .range(offset, offset + pageSize - 1);
    if (error) {
      return { data: all.length > 0 ? all : null, error };
    }
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
    offset += pageSize;
  }
  return { data: all, error: null };
}

export const posOrderRepo = {
  /** Get next sequential order number for tenant */
  async nextOrderNumber(tenantId = getCurrentTenantId()): Promise<number> {
    let maxNum = 0;

    // 1. From localStorage cache (tenant-specific key)
    try {
      if (typeof window !== 'undefined') {
        const raw = localStorage.getItem(`genx:pos_orders_cache:${tenantId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            for (const o of parsed) {
              if (o && o.tenantId === tenantId) {
                const n = Number(o.orderNumber ?? o.order_number) || 0;
                if (n > maxNum) maxNum = n;
              }
            }
          }
        }
      }
    } catch {}

    // 2. From local SQLite
    try {
      const db = await getDatabase();
      const rows = await db.select<any[]>(
        'SELECT order_number FROM pos_orders WHERE tenant_id = ?',
        [tenantId]
      );
      if (rows && rows.length > 0) {
        for (const r of rows) {
          const n = Number(r.order_number ?? r.orderNumber) || 0;
          if (n > maxNum) maxNum = n;
        }
      }
    } catch {}

    // 3. From Supabase (paginated fetch so >1000 orders never undercount)
    if (isSupabaseConfigured()) {
      try {
        const { data } = await fetchAllFromSupabase('pos_orders', tenantId, 'created_at', false, 'order_number');
        if (data && data.length > 0) {
          for (const r of data) {
            const n = Number(r.order_number) || 0;
            if (n > maxNum) maxNum = n;
          }
        }
      } catch (err) {
        console.warn('[db] Supabase nextOrderNumber error:', err);
      }
    }

    return maxNum + 1;
  },

  /**
   * Instant local-first query from memory cache, local SQLite, and IndexedDB (< 5ms).
   * Strictly enforces tenant isolation: orders from other tenants are never included.
   */
  async findLocal(tenantId = getCurrentTenantId()): Promise<POSOrder[]> {
    if (!tenantId) return [];
    const results: POSOrder[] = [];
    const seen = new Set<string>();

    // 1. From localStorage cache (instant synchronous retrieval)
    try {
      if (typeof window !== 'undefined') {
        const raw = localStorage.getItem(`genx:pos_orders_cache:${tenantId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            for (const o of parsed) {
              if (o && o.id && o.tenantId === tenantId && !seen.has(String(o.id))) {
                seen.add(String(o.id));
                results.push(sanitizePOSOrder(o));
              }
            }
          }
        }
      }
    } catch {}

    // 2. From local SQLite table (strictly filtered by tenantId)
    try {
      const db = await getDatabase();
      const rows = await db.select<any[]>(
        'SELECT * FROM pos_orders WHERE tenant_id = ? ORDER BY order_number DESC',
        [tenantId]
      );
      if (rows && rows.length > 0) {
        for (const r of rows) {
          const mapped = mapPOSOrder(r);
          if (mapped.tenantId === tenantId && !seen.has(mapped.id)) {
            seen.add(mapped.id);
            results.push(mapped);
          }
        }
      }
    } catch {}

    // 3. From IndexedDB offline_orders (STRICTLY filter by tenantId)
    try {
      const { getAllItems, OFFLINE_STORES } = await import('@/services/offlineDB');
      const offItems = await getAllItems(OFFLINE_STORES.orders);
      if (Array.isArray(offItems)) {
        for (const item of offItems) {
          // Strictly reject items belonging to other tenants
          if (item && item.tenantId === tenantId) {
            const id = String(item.clientOrderId || item.id || '');
            if (id && !seen.has(id)) {
              seen.add(id);
              const rawNum = Number(item.orderNumber ?? item.order_number);
              const orderNumber = Number.isFinite(rawNum) && rawNum > 0 ? rawNum : 0;
              results.push(sanitizePOSOrder({
                id,
                tenantId,
                orderNumber,
                status: 'PAID',
                customerName: item.customer?.name || item.customerName,
                paymentMethod: item.paymentMethod || 'cash',
                subtotal: Number(item.subtotal || 0),
                tax: Number(item.tax || 0),
                total: Number(item.total || 0),
                paidAmount: Number(item.paidAmount ?? item.total ?? 0),
                items: Array.isArray(item.items) ? item.items : [],
                notes: item.notes || undefined,
                createdAt: item.completedAt ? new Date(item.completedAt).getTime() : Date.now(),
                updatedAt: item.completedAt ? new Date(item.completedAt).getTime() : Date.now(),
              }));
            }
          }
        }
      }
    } catch {}

    const sorted = results.sort((a, b) => b.createdAt - a.createdAt);
    return deduplicateAndSequenceOrderNumbers(sorted, tenantId);
  },

  /**
   * Find all POS orders for tenant.
   * Server-authoritative when Supabase is reachable (overwrites stale local rows with same ID)
   * while preserving offline-only local orders that haven't reached Supabase yet.
   * Enforces 100% strict multi-tenant isolation.
   */
  async findAll(tenantId = getCurrentTenantId()): Promise<POSOrder[]> {
    if (!tenantId) return [];
    const local = await this.findLocal(tenantId);
    const mergedById = new Map<string, POSOrder>();
    for (const o of local) {
      if (o.tenantId === tenantId) {
        mergedById.set(o.id, sanitizePOSOrder(o));
      }
    }

    if (isSupabaseConfigured()) {
      try {
        const timeoutPromise = new Promise<void>((_, reject) =>
          setTimeout(() => reject(new Error('Supabase timeout')), 8000)
        );

        const fetchPromise = fetchAllFromSupabase('pos_orders', tenantId, 'created_at', false).then(
          ({ data, error }) => {
            if (!error && Array.isArray(data)) {
              for (const po of data) {
                if (String(po.tenant_id) === tenantId) {
                  const mapped = mapPOSOrder(po);
                  if (mapped.tenantId === tenantId) {
                    // Server is authoritative for any synced ID (fixes stale status/shifted amounts)
                    mergedById.set(mapped.id, mapped);
                  }
                }
              }
            }
          }
        );

        await Promise.race([fetchPromise, timeoutPromise]);
      } catch (err) {
        console.warn('[db] Supabase orders fetch error or timeout:', err);
      }
    }

    const filtered = Array.from(mergedById.values()).filter((o) => o.tenantId === tenantId);
    const sorted = filtered.sort((a, b) => b.createdAt - a.createdAt);
    const normalized = deduplicateAndSequenceOrderNumbers(sorted, tenantId);

    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(`genx:pos_orders_cache:${tenantId}`, JSON.stringify(normalized.slice(0, 300)));
      }
    } catch {}

    return normalized.filter((o) => o.tenantId === tenantId);
  },

  /** Find by status: ONGOING or PAID or CANCELLED */
  async findByStatus(status: POSOrder['status'], tenantId = getCurrentTenantId()): Promise<POSOrder[]> {
    if (!tenantId) return [];
    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await supabase
          .from('pos_orders')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('status', status)
          .order('order_number', { ascending: false });

        if (!error && data) {
          return data.map(mapPOSOrder);
        }
      } catch (err) {
        console.warn('[db] Supabase findByStatus error:', err);
      }
    }

    const db = await getDatabase();
    const rows = await db.select<any[]>(
      'SELECT * FROM pos_orders WHERE tenant_id = ? AND status = ? ORDER BY order_number DESC',
      [tenantId, status]
    );
    return rows.map(mapPOSOrder);
  },

  /** Find a single order by ID */
  async findById(id: string, tenantId = getCurrentTenantId()): Promise<POSOrder | null> {
    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await supabase
          .from('pos_orders')
          .select('*')
          .eq('id', id)
          .eq('tenant_id', tenantId)
          .single();

        if (!error && data) {
          return mapPOSOrder(data);
        }
      } catch (err) {
        console.warn('[db] Supabase findById error:', err);
      }
    }

    const db = await getDatabase();
    const rows = await db.select<any[]>(
      'SELECT * FROM pos_orders WHERE id = ? AND tenant_id = ?',
      [id, tenantId]
    );
    return rows.length ? mapPOSOrder(rows[0]) : null;
  },

  /** Create an ONGOING (in-progress) order */
  async createOngoing(input: {
    items: POSOrderItem[];
    subtotal: number;
    tax: number;
    total: number;
    customerName?: string;
    customerId?: string;
    notes?: string;
    tenantId?: string;
  }): Promise<POSOrder> {
    const tenantId = input.tenantId ?? getCurrentTenantId();
    const id = safeUUID();
    const now = Date.now();
    const orderNumber = await this.nextOrderNumber(tenantId);

    const order: POSOrder = {
      id,
      tenantId,
      orderNumber,
      status: 'ONGOING',
      customerName: input.customerName,
      customerId: input.customerId,
      subtotal: input.subtotal,
      tax: input.tax,
      total: input.total,
      items: input.items,
      notes: input.notes,
      createdAt: now,
      updatedAt: now,
    };

    if (isSupabaseConfigured()) {
      try {
        const fullPayload = {
          id: order.id,
          tenant_id: order.tenantId,
          order_number: order.orderNumber,
          status: order.status,
          customer_name: order.customerName || null,
          customer_id: order.customerId || null,
          subtotal: order.subtotal,
          tax: order.tax,
          total: order.total,
          items: JSON.stringify(order.items),
          notes: order.notes || null,
          created_at: order.createdAt,
          updated_at: order.updatedAt,
        };
        const { error: ongoingErr } = await supabase.from('pos_orders').upsert(fullPayload, { onConflict: 'id' });
        if (ongoingErr) {
          console.warn('[db] pos_orders createOngoing retry with safe payload:', ongoingErr.message);
          // Fallback payload without columns that might not exist yet
          await supabase.from('pos_orders').upsert({
            id: order.id,
            tenant_id: order.tenantId,
            order_number: String(order.orderNumber),
            status: order.status,
            customer_name: order.customerName || null,
            subtotal: order.subtotal,
            tax: order.tax,
            total: order.total,
            notes: JSON.stringify({ items: order.items, notes: order.notes }),
            created_at: order.createdAt,
            updated_at: order.updatedAt,
          }, { onConflict: 'id' });
        }
      } catch (err) {
        console.warn('[db] Supabase createOngoing error:', err);
      }
    }

    const db = await getDatabase();
    await db.execute(
      `INSERT INTO pos_orders (id, tenant_id, order_number, status, customer_name, customer_id, subtotal, tax, total, items, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        order.id, order.tenantId, order.orderNumber, order.status,
        order.customerName ?? null, order.customerId ?? null,
        order.subtotal, order.tax, order.total,
        JSON.stringify(order.items), order.notes ?? null,
        order.createdAt, order.updatedAt,
      ]
    );

    try {
      if (typeof window !== 'undefined' && order) {
        const cacheKey = `genx:pos_orders_cache:${tenantId}`;
        const raw = localStorage.getItem(cacheKey);
        const prev: POSOrder[] = raw ? JSON.parse(raw) : [];
        const next = [sanitizePOSOrder(order), ...prev.filter((o) => o && o.id !== order.id)];
        localStorage.setItem(cacheKey, JSON.stringify(next.slice(0, 300)));
      }
    } catch {}

    notifyPosOrdersUpdated(tenantId, order);
    return order;
  },

  /** Create a fully PAID order after successful payment */
  async createPaid(input: {
    items: POSOrderItem[];
    subtotal: number;
    discount?: number;
    tax: number;
    total: number;
    paidAmount: number;
    paymentMethod: string;
    customerName?: string;
    customerPhone?: string;
    phone?: string;
    customerId?: string;
    vehiclePlateNumber?: string;
    vehicleMakeModel?: string;
    vehicleMileage?: string | number;
    notes?: string;
    tenantId?: string;
    existingOrderId?: string;
  }): Promise<POSOrder> {
    const tenantId = input.tenantId ?? getCurrentTenantId();
    const now = Date.now();
    const db = await getDatabase();
    const deviceId = await getDeviceId();
    const phoneVal = (input.customerPhone || input.phone || '').trim() || undefined;

    let finalOrder: POSOrder | null = null;
    const orderId = input.existingOrderId ?? safeUUID();
    let orderNumber: number;
    if (input.existingOrderId) {
      const existing = await this.findById(input.existingOrderId, tenantId);
      orderNumber = existing?.orderNumber || (await this.nextOrderNumber(tenantId));
    } else {
      orderNumber = await this.nextOrderNumber(tenantId);
    }

    // 1. Direct Supabase Cloud Persistence (with collision retry for multi-device order_number races)
    if (isSupabaseConfigured()) {
      try {
        let resolvedVehicleId: string | null = null;
        if (input.vehiclePlateNumber) {
          try {
            const matchedVeh = await vehicleRepo.findByPlate(input.vehiclePlateNumber, tenantId);
            if (matchedVeh?.id && !matchedVeh.id.startsWith('v-')) {
              resolvedVehicleId = matchedVeh.id;
            }
          } catch {}
        }

        const buildSafePayload = (num: number) => ({
          id: orderId,
          tenant_id: tenantId,
          order_number: String(num),
          status: 'PAID',
          customer_name: input.customerName || null,
          customer_id: input.customerId || null,
          customer_phone: phoneVal || null,
          vehicle_id: resolvedVehicleId,
          vehicle_info: input.vehiclePlateNumber
            ? JSON.stringify({
                plateNumber: input.vehiclePlateNumber,
                makeModel: input.vehicleMakeModel,
                mileage: input.vehicleMileage,
                phone: phoneVal,
              })
            : null,
          payment_method: input.paymentMethod,
          subtotal: input.subtotal,
          discount: input.discount ?? 0,
          tax: input.tax,
          total: input.total,
          paid_amount: input.paidAmount,
          items: JSON.stringify(input.items),
          notes: JSON.stringify({
            items: input.items,
            notes: input.notes,
            paidAmount: input.paidAmount,
            customerPhone: phoneVal,
            phone: phoneVal,
            vehicle: input.vehiclePlateNumber
              ? {
                  plateNumber: input.vehiclePlateNumber,
                  makeModel: input.vehicleMakeModel,
                  mileage: input.vehicleMileage,
                  phone: phoneVal,
                }
              : undefined,
          }),
          created_at: now,
          updated_at: now,
        });

        let savedInSupabase = false;
        for (let attempt = 0; attempt < 3 && !savedInSupabase; attempt++) {
          const safePayload = buildSafePayload(orderNumber);
          const { error: upsertErr } = await supabase
            .from('pos_orders')
            .upsert(safePayload, { onConflict: 'id' });

          if (!upsertErr) {
            savedInSupabase = true;
            break;
          }

          const msg = (upsertErr.message || '').toLowerCase();
          if (msg.includes('unique') || msg.includes('duplicate') || upsertErr.code === '23505') {
            // Another device took this order_number; advance and retry
            orderNumber = await this.nextOrderNumber(tenantId);
            if (attempt > 0) orderNumber += attempt;
            continue;
          }

          // Fallback minimal payload if any optional column is missing
          const { error: minErr } = await supabase.from('pos_orders').upsert(
            {
              id: orderId,
              tenant_id: tenantId,
              order_number: String(orderNumber),
              status: 'PAID',
              customer_name: input.customerName || null,
              payment_method: input.paymentMethod,
              subtotal: input.subtotal,
              discount: input.discount ?? 0,
              tax: input.tax,
              total: input.total,
              notes: safePayload.notes,
              created_at: now,
              updated_at: now,
            },
            { onConflict: 'id' }
          );
          if (!minErr) {
            savedInSupabase = true;
            break;
          }
          if ((minErr.message || '').toLowerCase().includes('unique') || minErr.code === '23505') {
            orderNumber = (await this.nextOrderNumber(tenantId)) + attempt + 1;
          } else {
            console.error('[db] pos_orders safe upsert error:', minErr.message);
            break;
          }
        }

        // Also mirror to standard `orders` and `order_items` tables so dashboard & reports see it
        try {
          await supabase.from('orders').upsert({
            id: orderId,
            tenant_id: tenantId,
            order_number: `ORD-${orderNumber}`,
            customer_id: input.customerId || null,
            subtotal: input.subtotal,
            discount: input.discount ?? 0,
            tax: input.tax,
            total: input.total,
            payment_method: input.paymentMethod,
            status: 'completed',
            notes: JSON.stringify({
              notes: input.notes || null,
              customerPhone: phoneVal,
              phone: phoneVal,
              vehicle: input.vehiclePlateNumber ? {
                plateNumber: input.vehiclePlateNumber,
                makeModel: input.vehicleMakeModel,
                mileage: input.vehicleMileage,
                phone: phoneVal,
              } : undefined,
            }),
            created_at: now,
            updated_at: now,
          }, { onConflict: 'id' });

          if (input.items && input.items.length > 0) {
            const itemRows = input.items.map((it) => ({
              id: safeUUID(),
              order_id: orderId,
              tenant_id: tenantId,
              product_id: String(it.id),
              name: it.name,
              sku: String(it.id),
              quantity: it.quantity,
              price: it.price,
              discount: 0,
              tax: 0,
              total: it.price * it.quantity,
            }));
            await supabase.from('order_items').upsert(itemRows, { onConflict: 'id' });
          }
        } catch (stdErr) {
          console.warn('[db] standard orders mirror error:', stdErr);
        }

        // Deduct inventory in Supabase products
        for (const item of input.items) {
          if (item.type !== 'service' && item.quantity > 0) {
            const { data } = await supabase
              .from('products')
              .select('stock')
              .eq('id', String(item.id))
              .eq('tenant_id', tenantId)
              .single();

            if (data) {
              const current = Number(data.stock || 0);
              await supabase
                .from('products')
                .update({ stock: Math.max(0, current - item.quantity), updated_at: now })
                .eq('id', String(item.id))
                .eq('tenant_id', tenantId);
            }
          }
        }
      } catch (err) {
        console.warn('[db] Supabase createPaid error:', err);
      }
    }

    // 2. Local Database Transaction
    await db.transaction(async (tx) => {
      for (const item of input.items) {
        if (item.type !== 'service' && item.quantity > 0) {
          try {
            await tx.execute(
              'UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ? AND tenant_id = ?',
              [item.quantity, now, String(item.id), tenantId]
            );

            await stockMovementRepo.insert(
              {
                id: safeUUID(),
                tenantId,
                productId: String(item.id),
                quantityDelta: -item.quantity,
                movementType: 'SALE',
                referenceType: 'pos_order',
                referenceId: orderId,
                deviceId,
                notes: `Auto care sale of ${item.name}`,
                createdAt: now,
              },
              tx
            );
          } catch {
            // ignore local mock stock check
          }
        }
      }

      if (input.existingOrderId) {
        try {
          await tx.execute(
            `UPDATE pos_orders SET status='PAID', payment_method=?, paid_amount=?, subtotal=?, tax=?, total=?, items=?, customer_name=?, customer_id=?, customer_phone=?, vehicle_plate_number=?, vehicle_make_model=?, vehicle_mileage=?, updated_at=? WHERE id=? AND tenant_id=?`,
            [
              input.paymentMethod, input.paidAmount,
              input.subtotal, input.tax, input.total,
              JSON.stringify(input.items),
              input.customerName ?? null, input.customerId ?? null, phoneVal ?? null,
              input.vehiclePlateNumber ?? null, input.vehicleMakeModel ?? null, input.vehicleMileage != null ? String(input.vehicleMileage) : null,
              now, input.existingOrderId, tenantId,
            ]
          );
        } catch {
          try {
            await tx.execute(
              `UPDATE pos_orders SET status='PAID', payment_method=?, paid_amount=?, subtotal=?, tax=?, total=?, items=?, customer_name=?, customer_id=?, vehicle_plate_number=?, vehicle_make_model=?, vehicle_mileage=?, updated_at=? WHERE id=? AND tenant_id=?`,
              [
                input.paymentMethod, input.paidAmount,
                input.subtotal, input.tax, input.total,
                JSON.stringify(input.items),
                input.customerName ?? null, input.customerId ?? null,
                input.vehiclePlateNumber ?? null, input.vehicleMakeModel ?? null, input.vehicleMileage != null ? String(input.vehicleMileage) : null,
                now, input.existingOrderId, tenantId,
              ]
            );
          } catch {
            await tx.execute(
              `UPDATE pos_orders SET status='PAID', payment_method=?, paid_amount=?, subtotal=?, tax=?, total=?, items=?, customer_name=?, customer_id=?, updated_at=? WHERE id=? AND tenant_id=?`,
              [
                input.paymentMethod, input.paidAmount,
                input.subtotal, input.tax, input.total,
                JSON.stringify(input.items),
                input.customerName ?? null, input.customerId ?? null,
                now, input.existingOrderId, tenantId,
              ]
            );
          }
        }
        const rows = await tx.select<any[]>(
          'SELECT * FROM pos_orders WHERE id = ? AND tenant_id = ?',
          [input.existingOrderId, tenantId]
        );
        if (rows.length > 0 && rows[0]) {
          finalOrder = mapPOSOrder(rows[0]);
        }
      }

      if (!finalOrder) {
        finalOrder = {
          id: orderId,
          tenantId,
          orderNumber,
          status: 'PAID',
          customerName: input.customerName,
          customerPhone: phoneVal,
          phone: phoneVal,
          customerId: input.customerId,
          vehiclePlateNumber: input.vehiclePlateNumber,
          vehicleMakeModel: input.vehicleMakeModel,
          vehicleMileage: input.vehicleMileage,
          paymentMethod: input.paymentMethod,
          subtotal: input.subtotal,
          tax: input.tax,
          total: input.total,
          paidAmount: input.paidAmount,
          items: input.items,
          notes: input.notes,
          createdAt: now,
          updatedAt: now,
        };

        try {
          await tx.execute(
            `INSERT INTO pos_orders (id, tenant_id, order_number, status, customer_name, customer_id, customer_phone, vehicle_plate_number, vehicle_make_model, vehicle_mileage, payment_method, subtotal, tax, total, paid_amount, items, notes, created_at, updated_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [
              finalOrder.id, finalOrder.tenantId, finalOrder.orderNumber, finalOrder.status,
              finalOrder.customerName ?? null, finalOrder.customerId ?? null, phoneVal ?? null,
              input.vehiclePlateNumber ?? null, input.vehicleMakeModel ?? null, input.vehicleMileage != null ? String(input.vehicleMileage) : null,
              finalOrder.paymentMethod,
              finalOrder.subtotal, finalOrder.tax, finalOrder.total, finalOrder.paidAmount,
              JSON.stringify(finalOrder.items), finalOrder.notes ?? null,
              finalOrder.createdAt, finalOrder.updatedAt,
            ]
          );
        } catch {
          try {
            await tx.execute(
              `INSERT INTO pos_orders (id, tenant_id, order_number, status, customer_name, customer_id, vehicle_plate_number, vehicle_make_model, vehicle_mileage, payment_method, subtotal, tax, total, paid_amount, items, notes, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
              [
                finalOrder.id, finalOrder.tenantId, finalOrder.orderNumber, finalOrder.status,
                finalOrder.customerName ?? null, finalOrder.customerId ?? null,
                input.vehiclePlateNumber ?? null, input.vehicleMakeModel ?? null, input.vehicleMileage != null ? String(input.vehicleMileage) : null,
                finalOrder.paymentMethod,
                finalOrder.subtotal, finalOrder.tax, finalOrder.total, finalOrder.paidAmount,
                JSON.stringify(finalOrder.items), finalOrder.notes ?? null,
                finalOrder.createdAt, finalOrder.updatedAt,
              ]
            );
          } catch {
            await tx.execute(
              `INSERT INTO pos_orders (id, tenant_id, order_number, status, customer_name, customer_id, payment_method, subtotal, tax, total, paid_amount, items, notes, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
              [
                finalOrder.id, finalOrder.tenantId, finalOrder.orderNumber, finalOrder.status,
                finalOrder.customerName ?? null, finalOrder.customerId ?? null, finalOrder.paymentMethod,
                finalOrder.subtotal, finalOrder.tax, finalOrder.total, finalOrder.paidAmount,
                JSON.stringify(finalOrder.items), finalOrder.notes ?? null,
                finalOrder.createdAt, finalOrder.updatedAt,
              ]
            );
          }
        }
      }
    });

    if (!finalOrder) {
      finalOrder = {
        id: orderId,
        tenantId,
        orderNumber,
        status: 'PAID',
        customerName: input.customerName,
        customerPhone: phoneVal,
        phone: phoneVal,
        customerId: input.customerId,
        vehiclePlateNumber: input.vehiclePlateNumber,
        vehicleMakeModel: input.vehicleMakeModel,
        vehicleMileage: input.vehicleMileage,
        paymentMethod: input.paymentMethod,
        subtotal: input.subtotal,
        tax: input.tax,
        total: input.total,
        paidAmount: input.paidAmount,
        items: input.items,
        notes: input.notes,
        createdAt: now,
        updatedAt: now,
      };
    }

    const sanitized = sanitizePOSOrder(finalOrder);

    try {
      if (typeof window !== 'undefined' && sanitized) {
        const cacheKey = `genx:pos_orders_cache:${tenantId}`;
        const raw = localStorage.getItem(cacheKey);
        const prev: POSOrder[] = raw ? JSON.parse(raw) : [];
        const next = [sanitized, ...prev.filter((o) => o && o.id !== sanitized.id)];
        localStorage.setItem(cacheKey, JSON.stringify(next.slice(0, 300)));
      }
    } catch {}

    notifyPosOrdersUpdated(tenantId, sanitized);
    return sanitized;
  },

  /** Soft-delete: set status to CANCELLED */
  async cancel(id: string, tenantId = getCurrentTenantId()): Promise<void> {
    const now = Date.now();
    if (isSupabaseConfigured()) {
      try {
        await supabase
          .from('pos_orders')
          .update({ status: 'CANCELLED', updated_at: now })
          .eq('id', id)
          .eq('tenant_id', tenantId);
      } catch (err) {
        console.warn('[db] Supabase pos_order cancel error:', err);
      }
    }
    const db = await getDatabase();
    await db.execute(
      `UPDATE pos_orders SET status='CANCELLED', updated_at=? WHERE id=? AND tenant_id=?`,
      [now, id, tenantId]
    );

    try {
      if (typeof window !== 'undefined') {
        const cacheKey = `genx:pos_orders_cache:${tenantId}`;
        const raw = localStorage.getItem(cacheKey);
        if (raw) {
          const prev: POSOrder[] = JSON.parse(raw);
          const next = prev.map((o) => (o.id === id ? { ...o, status: 'CANCELLED' as const, updatedAt: now } : o));
          localStorage.setItem(cacheKey, JSON.stringify(next));
        }
      }
    } catch {}
    notifyPosOrdersUpdated(tenantId);
  },

  /**
   * Delete all orders for a specific day and reset order number sequence
   * to the last order number of the previous day.
   */
  async clearDayOrders(
    targetDate: Date = new Date(),
    tenantId = getCurrentTenantId()
  ): Promise<{ deletedCount: number; lastOrderNumber: number }> {
    const startOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate()).getTime();
    const endOfDay = startOfDay + 24 * 60 * 60 * 1000 - 1;

    // 1. Find all orders first
    const allOrders = await this.findAll(tenantId);
    const dayOrders = allOrders.filter((o) => o.createdAt >= startOfDay && o.createdAt <= endOfDay);
    const remainingOrders = allOrders.filter((o) => o.createdAt < startOfDay || o.createdAt > endOfDay);

    // 2. Determine previous day's last order number (orders created before startOfDay)
    const priorOrders = allOrders.filter((o) => o.createdAt < startOfDay);
    const lastOrderNumber = priorOrders.reduce((max, o) => Math.max(max, Number(o.orderNumber) || 0), 0);

    const deletedIds = dayOrders.map((o) => o.id);

    if (deletedIds.length > 0) {
      // 3. Delete from Supabase
      if (isSupabaseConfigured()) {
        try {
          await supabase
            .from('pos_orders')
            .delete()
            .eq('tenant_id', tenantId)
            .in('id', deletedIds);

          await supabase
            .from('orders')
            .delete()
            .eq('tenant_id', tenantId)
            .in('id', deletedIds);
        } catch (err) {
          console.warn('[db] Supabase clearDayOrders error:', err);
        }
      }

      // 4. Delete from SQLite
      try {
        const db = await getDatabase();
        for (const id of deletedIds) {
          await db.execute(
            'DELETE FROM pos_orders WHERE id = ? AND tenant_id = ?',
            [id, tenantId]
          );
        }
      } catch (err) {
        console.warn('[db] SQLite clearDayOrders error:', err);
      }

      // 5. Delete from IndexedDB offline_orders
      try {
        const { deleteItem, getAllItems, OFFLINE_STORES } = await import('@/services/offlineDB');
        const offItems = await getAllItems(OFFLINE_STORES.orders);
        if (Array.isArray(offItems)) {
          for (const item of offItems) {
            const time = item.completedAt ? new Date(item.completedAt).getTime() : 0;
            if (time >= startOfDay && time <= endOfDay) {
              await deleteItem(OFFLINE_STORES.orders, item.clientOrderId);
            }
          }
        }
      } catch {}

      // 6. Update localStorage cache
      try {
        if (typeof window !== 'undefined') {
          const cacheKey = `genx:pos_orders_cache:${tenantId}`;
          localStorage.setItem(cacheKey, JSON.stringify(remainingOrders.slice(0, 150)));
        }
      } catch {}
    }

    return {
      deletedCount: dayOrders.length,
      lastOrderNumber,
    };
  },

  /** Hard-delete an order permanently from all stores (Supabase, SQLite, IndexedDB, cache) */
  async deleteOrder(id: string, tenantId = getCurrentTenantId()): Promise<void> {
    // 1. Delete from Supabase
    if (isSupabaseConfigured()) {
      try {
        await supabase.from('pos_orders').delete().eq('id', id).eq('tenant_id', tenantId);
        await supabase.from('orders').delete().eq('id', id).eq('tenant_id', tenantId);
        await supabase.from('order_items').delete().eq('order_id', id).eq('tenant_id', tenantId);
      } catch (err) {
        console.warn('[db] Supabase pos_order delete error:', err);
      }
    }

    // 2. Delete from SQLite
    try {
      const db = await getDatabase();
      await db.execute('DELETE FROM pos_orders WHERE id = ? AND tenant_id = ?', [id, tenantId]);
      await db.execute('DELETE FROM orders WHERE id = ? AND tenant_id = ?', [id, tenantId]);
    } catch {}

    // 3. Delete from IndexedDB offline_orders
    try {
      const { deleteItem, OFFLINE_STORES } = await import('@/services/offlineDB');
      await deleteItem(OFFLINE_STORES.orders, id);
    } catch {}

    // 4. Update localStorage cache
    try {
      if (typeof window !== 'undefined') {
        const cacheKey = `genx:pos_orders_cache:${tenantId}`;
        const raw = localStorage.getItem(cacheKey);
        if (raw) {
          const prev: POSOrder[] = JSON.parse(raw);
          const next = prev.filter((o) => o.id !== id);
          localStorage.setItem(cacheKey, JSON.stringify(next));
        }
      }
    } catch {}
  },

  /** Delete every single POS order from all stores (Supabase, SQLite, IndexedDB, localStorage).
   *  After this, nextOrderNumber will return 1 (i.e. #0001). */
  async resetAllOrders(tenantId = getCurrentTenantId()): Promise<{ deletedCount: number }> {
    let deletedCount = 0;

    // 1. Delete from Supabase pos_orders, orders, and order_items
    if (isSupabaseConfigured()) {
      try {
        const { data: sbOrders } = await supabase
          .from('pos_orders')
          .select('id')
          .eq('tenant_id', tenantId);
        if (sbOrders && sbOrders.length > 0) {
          await supabase
            .from('pos_orders')
            .delete()
            .eq('tenant_id', tenantId);
          deletedCount += sbOrders.length;
        }
      } catch (e) {
        console.warn('[resetAllOrders] Supabase pos_orders delete error:', e);
      }

      try {
        await supabase.from('orders').delete().eq('tenant_id', tenantId);
      } catch {}

      try {
        await supabase.from('order_items').delete().eq('tenant_id', tenantId);
      } catch {}
    }

    // 2. Delete from SQLite (tauri-mock or native)
    try {
      const db = await getDatabase();
      await db.execute('DELETE FROM pos_orders WHERE tenant_id = ?', [tenantId]);
      await db.execute('DELETE FROM orders WHERE tenant_id = ?', [tenantId]);
    } catch {}

    // 3. Delete from IndexedDB (OFFLINE_STORES.orders in genx_cloud_pos and genx_pos_db)
    try {
      const { clearStore, OFFLINE_STORES } = await import('@/services/offlineDB');
      await clearStore(OFFLINE_STORES.orders);
    } catch {}

    try {
      if (typeof window !== 'undefined' && 'indexedDB' in window) {
        for (const dbName of ['genx_cloud_pos', 'genx_pos_db']) {
          const req = indexedDB.open(dbName);
          req.onsuccess = () => {
            const db = req.result;
            for (const store of Array.from(db.objectStoreNames)) {
              if (store.toLowerCase().includes('order')) {
                try {
                  const tx = db.transaction(store, 'readwrite');
                  tx.objectStore(store).clear();
                } catch {}
              }
            }
          };
        }
      }
    } catch {}

    // 4. Clear localStorage cache
    try {
      if (typeof window !== 'undefined') {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (
            key &&
            (key.startsWith('genx:pos_orders_cache') ||
              key === 'pos_orders' ||
              key.startsWith('pos_orders') ||
              key === 'orders' ||
              key.startsWith('orders_') ||
              key.includes('orderNumber') ||
              key.includes('order_number') ||
              key.includes('currentOrderNumber'))
          ) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach((k) => localStorage.removeItem(k));
      }
    } catch {}

    return { deletedCount };
  },
};

// ─── Repositories ─────────────────────────────────────────────────────────────

export const jobRepo = {
  async findAll(tenantId = getCurrentTenantId()): Promise<ServiceJob[]> {
    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await supabase
          .from('service_jobs')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('created_at', { ascending: false });

        if (!error && data) {
          return data.map(mapJob);
        }
      } catch (err) {
        console.warn('[db] Supabase service_jobs findAll error:', err);
      }
    }

    const db = await getDatabase();
    const rows = await db.select<any[]>('SELECT * FROM service_jobs WHERE tenant_id = ? ORDER BY created_at DESC', [tenantId]);
    return rows.map(mapJob);
  },

  async findByStatus(status: string, tenantId = getCurrentTenantId()): Promise<ServiceJob[]> {
    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await supabase
          .from('service_jobs')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('status', status)
          .order('created_at', { ascending: false });

        if (!error && data) {
          return data.map(mapJob);
        }
      } catch (err) {
        console.warn('[db] Supabase service_jobs findByStatus error:', err);
      }
    }

    const db = await getDatabase();
    const rows = await db.select<any[]>('SELECT * FROM service_jobs WHERE tenant_id = ? AND status = ? ORDER BY created_at DESC', [tenantId, status]);
    return rows.map(mapJob);
  },

  async findById(id: string, tenantId = getCurrentTenantId()): Promise<ServiceJob | null> {
    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await supabase
          .from('service_jobs')
          .select('*')
          .eq('id', id)
          .eq('tenant_id', tenantId)
          .single();

        if (!error && data) {
          return mapJob(data);
        }
      } catch (err) {
        console.warn('[db] Supabase service_jobs findById error:', err);
      }
    }

    const db = await getDatabase();
    const rows = await db.select<any[]>('SELECT * FROM service_jobs WHERE id = ? AND tenant_id = ?', [id, tenantId]);
    return rows.length ? mapJob(rows[0]) : null;
  },

  async create(job: Omit<ServiceJob, 'id' | 'createdAt' | 'updatedAt'>): Promise<ServiceJob> {
    const id = safeUUID();
    const now = Date.now();

    if (isSupabaseConfigured()) {
      try {
        await supabase.from('service_jobs').upsert({
          id,
          tenant_id: job.tenantId,
          job_number: job.jobNumber,
          customer_id: job.customerId || null,
          customer_name: job.customerName,
          vehicle_id: job.vehicleId || null,
          vehicle_summary: job.vehicleSummary,
          status: job.status,
          priority: job.priority,
          mechanic_id: job.mechanicId || null,
          mechanic_name: job.mechanicName || null,
          estimated_hours: job.estimatedHours || null,
          notes: job.notes || null,
          created_at: now,
          updated_at: now,
        });
      } catch (err) {
        console.warn('[db] Supabase service_job create error:', err);
      }
    }

    const db = await getDatabase();
    await db.execute(
      `INSERT INTO service_jobs (id, tenant_id, job_number, customer_id, customer_name, vehicle_id, vehicle_summary, status, priority, mechanic_id, mechanic_name, estimated_hours, notes, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id, job.tenantId, job.jobNumber, job.customerId || null, job.customerName,
        job.vehicleId || null, job.vehicleSummary, job.status, job.priority,
        job.mechanicId || null, job.mechanicName || null, job.estimatedHours || null,
        job.notes || null, now, now
      ]
    );
    return {
      id,
      tenantId: job.tenantId,
      jobNumber: job.jobNumber,
      customerId: job.customerId,
      customerName: job.customerName,
      vehicleId: job.vehicleId,
      vehicleSummary: job.vehicleSummary,
      status: job.status,
      priority: job.priority,
      mechanicId: job.mechanicId,
      mechanicName: job.mechanicName,
      estimatedHours: job.estimatedHours,
      notes: job.notes,
      createdAt: now,
      updatedAt: now,
    };
  },

  async updateStatus(id: string, status: ServiceJob['status'], extras: Partial<{ actualHours: number; startedAt: number; completedAt: number }> = {}, tenantId = getCurrentTenantId()): Promise<void> {
    const now = Date.now();
    if (isSupabaseConfigured()) {
      try {
        const payload: Record<string, any> = { status, updated_at: now };
        if (extras.actualHours !== undefined) payload.actual_hours = extras.actualHours;
        if (extras.startedAt !== undefined) payload.started_at = extras.startedAt;
        if (extras.completedAt !== undefined) payload.completed_at = extras.completedAt;

        await supabase.from('service_jobs').update(payload).eq('id', id).eq('tenant_id', tenantId);
      } catch (err) {
        console.warn('[db] Supabase updateStatus error:', err);
      }
    }

    const db = await getDatabase();
    await db.execute(
      `UPDATE service_jobs SET status = ?, actual_hours = COALESCE(?, actual_hours), started_at = COALESCE(?, started_at), completed_at = COALESCE(?, completed_at), updated_at = ? WHERE id = ? AND tenant_id = ?`,
      [status, extras.actualHours ?? null, extras.startedAt ?? null, extras.completedAt ?? null, now, id, tenantId]
    );
  },

  async update(id: string, data: Partial<ServiceJob>, tenantId = getCurrentTenantId()): Promise<void> {
    const now = Date.now();
    if (isSupabaseConfigured()) {
      try {
        const payload: Record<string, any> = { updated_at: now };
        if (data.customerName !== undefined) payload.customer_name = data.customerName;
        if (data.vehicleSummary !== undefined) payload.vehicle_summary = data.vehicleSummary;
        if (data.status !== undefined) payload.status = data.status;
        if (data.priority !== undefined) payload.priority = data.priority;
        if (data.mechanicName !== undefined) payload.mechanic_name = data.mechanicName;
        if (data.estimatedHours !== undefined) payload.estimated_hours = data.estimatedHours;
        if (data.notes !== undefined) payload.notes = data.notes;

        await supabase.from('service_jobs').update(payload).eq('id', id).eq('tenant_id', tenantId);
      } catch (err) {
        console.warn('[db] Supabase job update error:', err);
      }
    }

    const db = await getDatabase();
    await db.execute(
      `UPDATE service_jobs SET customer_name = COALESCE(?, customer_name), vehicle_summary = COALESCE(?, vehicle_summary), status = COALESCE(?, status), priority = COALESCE(?, priority), mechanic_name = COALESCE(?, mechanic_name), estimated_hours = COALESCE(?, estimated_hours), notes = COALESCE(?, notes), updated_at = ? WHERE id = ? AND tenant_id = ?`,
      [data.customerName ?? null, data.vehicleSummary ?? null, data.status ?? null,
       data.priority ?? null, data.mechanicName ?? null, data.estimatedHours ?? null,
       data.notes ?? null, now, id, tenantId]
    );
  },

  async nextJobNumber(tenantId = getCurrentTenantId()): Promise<string> {
    if (isSupabaseConfigured()) {
      try {
        const { count } = await supabase
          .from('service_jobs')
          .select('*', { count: 'exact', head: true })
          .eq('tenant_id', tenantId);

        const n = (count || 0) + 1;
        return `JOB-${String(n).padStart(3, '0')}`;
      } catch (err) {
        console.warn('[db] Supabase nextJobNumber error:', err);
      }
    }

    const db = await getDatabase();
    const rows = await db.select<any[]>('SELECT COUNT(*) as count FROM service_jobs WHERE tenant_id = ?', [tenantId]);
    const n = (rows[0]?.count || 0) + 1;
    return `JOB-${String(n).padStart(3, '0')}`;
  },

  async getStats(tenantId = getCurrentTenantId()): Promise<{ active: number; pending: number; completedToday: number; revenue: number }> {
    const todayStart = new Date(); todayStart.setHours(0,0,0,0);

    if (isSupabaseConfigured()) {
      try {
        const [activeRes, pendingRes, compRes, invRes] = await Promise.all([
          supabase.from('service_jobs').select('*', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'in_progress'),
          supabase.from('service_jobs').select('*', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'pending'),
          supabase.from('service_jobs').select('*', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'completed').gte('completed_at', todayStart.getTime()),
          supabase.from('auto_care_invoices').select('total').eq('tenant_id', tenantId).gte('created_at', todayStart.getTime()),
        ]);

        const rev = (invRes.data || []).reduce((sum, inv) => sum + (Number(inv.total) || 0), 0);
        return {
          active: activeRes.count || 0,
          pending: pendingRes.count || 0,
          completedToday: compRes.count || 0,
          revenue: rev,
        };
      } catch (err) {
        console.warn('[db] Supabase getStats error:', err);
      }
    }

    const db = await getDatabase();
    const [active, pending, completedToday] = await Promise.all([
      db.select<any[]>("SELECT COUNT(*) as c FROM service_jobs WHERE tenant_id=? AND status='in_progress'", [tenantId]),
      db.select<any[]>("SELECT COUNT(*) as c FROM service_jobs WHERE tenant_id=? AND status='pending'", [tenantId]),
      db.select<any[]>('SELECT COUNT(*) as c FROM service_jobs WHERE tenant_id=? AND status=\'completed\' AND completed_at >= ?', [tenantId, todayStart.getTime()]),
    ]);
    const rev = await db.select<any[]>('SELECT COALESCE(SUM(total),0) as r FROM auto_care_invoices WHERE tenant_id=? AND created_at >= ?', [tenantId, todayStart.getTime()]);
    return { active: active[0]?.c || 0, pending: pending[0]?.c || 0, completedToday: completedToday[0]?.c || 0, revenue: rev[0]?.r || 0 };
  },
};

export const serviceRepo = {
  async findAll(tenantId = getCurrentTenantId()): Promise<AutoCareService[]> {
    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await supabase
          .from('auto_care_services')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('is_active', 1)
          .order('name');

        if (!error && data) {
          return data.map(mapService);
        }
      } catch (err) {
        console.warn('[db] Supabase services findAll error:', err);
      }
    }

    const db = await getDatabase();
    const rows = await db.select<any[]>('SELECT * FROM auto_care_services WHERE tenant_id = ? AND is_active = 1 ORDER BY category, name', [tenantId]);
    return rows.map(mapService);
  },
};

export const vehicleRepo = {
  async findAll(tenantId = getCurrentTenantId()): Promise<Vehicle[]> {
    const mergedByNormPlate = new Map<string, Vehicle>();

    const upsertIntoMap = (v: Vehicle, overwriteExisting: boolean) => {
      if (!v || v.tenantId !== tenantId) return;
      if (isShadowPhoneVehicle(v) || looksLikePhoneNumber(v.licensePlate)) return;
      const norm = normalizePlate(v.licensePlate);
      if (!norm) return;
      const existing = mergedByNormPlate.get(norm);
      if (!existing) {
        mergedByNormPlate.set(norm, v);
      } else if (overwriteExisting) {
        // Merge safely without losing mileage/phone/customerName
        mergedByNormPlate.set(norm, {
          ...existing,
          ...v,
          customerName: v.customerName || existing.customerName,
          phone: v.phone || existing.phone,
          customerPhone: v.customerPhone || v.phone || existing.customerPhone || existing.phone,
          mileage: v.mileage ?? existing.mileage,
        });
      }
    };

    // 1. From localStorage cache (instant synchronous fallback)
    try {
      if (typeof window !== 'undefined') {
        const raw = localStorage.getItem(`genx:vehicles_cache:${tenantId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            for (const v of parsed) {
              upsertIntoMap(v, false);
            }
          }
        }
      }
    } catch {}

    // 2. From local SQLite database
    try {
      const db = await getDatabase();
      const rows = await db.select<any[]>('SELECT * FROM vehicles WHERE tenant_id = ? ORDER BY updated_at DESC', [tenantId]);
      if (rows && rows.length > 0) {
        for (const r of rows) {
          upsertIntoMap(mapVehicle(r), false);
        }
      }
    } catch {}

    // 3. From Supabase Cloud vehicles table (paginated, server authoritative)
    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await fetchAllFromSupabase('vehicles', tenantId, 'updated_at', false);
        if (!error && Array.isArray(data)) {
          for (const row of data) {
            if (String(row.tenant_id) === tenantId) {
              upsertIntoMap(mapVehicle(row), true);
            }
          }
        }
      } catch (err) {
        console.warn('[db] Supabase vehicles findAll error:', err);
      }
    }

    // 4. Synthesize vehicles from pos_orders only when not already in vehicles (ignore phone-as-plate)
    try {
      const allOrders = await posOrderRepo.findLocal(tenantId);
      for (const ord of allOrders) {
        if (ord.tenantId !== tenantId) continue;
        let plate = (ord.vehiclePlateNumber || '').trim().toUpperCase();
        let makeModel = ord.vehicleMakeModel || '';
        let mileage = ord.vehicleMileage != null && ord.vehicleMileage !== '' ? Number(ord.vehicleMileage) : undefined;
        let customerName = ord.customerName;

        if (!plate && ord.notes) {
          const parsed = parseJsonSafe(ord.notes);
          if (parsed?.vehicle?.plateNumber || parsed?.vehicle?.regNo) {
            plate = String(parsed.vehicle.plateNumber || parsed.vehicle.regNo).trim().toUpperCase();
            if (parsed.vehicle.makeModel) makeModel = parsed.vehicle.makeModel;
            if (parsed.vehicle.mileage != null && parsed.vehicle.mileage !== '') mileage = Number(parsed.vehicle.mileage);
          }
        }

        if (!plate || looksLikePhoneNumber(plate)) continue;
        const norm = normalizePlate(plate);
        if (norm && !mergedByNormPlate.has(norm)) {
          const parts = makeModel.split(' ');
          const make = parts[0] || 'Vehicle';
          const model = parts.slice(1).join(' ') || '';
          const ordPhone = (ord.customerPhone || ord.phone || '').trim() || undefined;
          mergedByNormPlate.set(norm, {
            id: `v-${norm}`,
            tenantId,
            licensePlate: plate,
            make,
            model,
            year: new Date(ord.createdAt).getFullYear(),
            customerName,
            phone: ordPhone,
            customerPhone: ordPhone,
            mileage: Number.isFinite(mileage) ? mileage : undefined,
            createdAt: ord.createdAt,
            updatedAt: ord.createdAt,
          });
        }
      }
    } catch (e) {
      console.warn('[db] Error synthesizing vehicles from orders:', e);
    }

    const filtered = Array.from(mergedByNormPlate.values()).filter((v) => v.tenantId === tenantId);

    // Fallback: for any vehicle with missing phone, check if any order with matching normalized plate has a phone
    try {
      const allOrders = await posOrderRepo.findLocal(tenantId);
      const platePhoneMap = new Map<string, string>();
      for (const ord of allOrders) {
        const p = (ord.customerPhone || ord.phone || '').trim();
        const norm = normalizePlate(ord.vehiclePlateNumber);
        if (p && norm && !platePhoneMap.has(norm)) {
          platePhoneMap.set(norm, p);
        }
      }
      for (const v of filtered) {
        if (!v.phone) {
          const matched = platePhoneMap.get(normalizePlate(v.licensePlate));
          if (matched) {
            v.phone = matched;
            v.customerPhone = matched;
          }
        }
      }
    } catch {}

    // Save to cache (up to 500 vehicles so older vehicles aren't truncated)
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(`genx:vehicles_cache:${tenantId}`, JSON.stringify(filtered.slice(0, 500)));
      }
    } catch {}

    return filtered.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  },

  async create(v: Omit<Vehicle, 'id' | 'createdAt' | 'updatedAt'>): Promise<Vehicle> {
    return this.upsertByPlate(v);
  },

  async findByPlate(plate: string, tenantId = getCurrentTenantId()): Promise<Vehicle | null> {
    const cleanPlate = (plate || '').trim().toUpperCase();
    const targetNorm = normalizePlate(cleanPlate);
    if (!targetNorm) return null;

    const all = await this.findAll(tenantId);
    const found = all.find(
      (v) =>
        v.licensePlate.trim().toUpperCase() === cleanPlate ||
        normalizePlate(v.licensePlate) === targetNorm
    );
    return found || null;
  },

  async upsertByPlate(v: {
    tenantId?: string;
    customerName?: string;
    customerId?: string;
    phone?: string;
    customerPhone?: string;
    make: string;
    model: string;
    year?: number;
    licensePlate: string;
    vin?: string;
    color?: string;
    mileage?: number | string;
    notes?: string;
  }): Promise<Vehicle> {
    const tenantId = v.tenantId || getCurrentTenantId();
    const inputPlateClean = (v.licensePlate || '').trim().toUpperCase();
    const existing = await this.findByPlate(inputPlateClean, tenantId);
    // Do NOT overwrite an already-stored license_plate format (e.g. preserve existing spacing/dashes)
    const plateToStore = existing?.licensePlate || inputPlateClean;

    const id = existing?.id && !existing.id.startsWith('v-') ? existing.id : safeUUID();
    const now = Date.now();
    const createdAt = existing?.createdAt || now;
    const mileageNum = v.mileage != null && v.mileage !== '' ? Number(v.mileage) : (existing?.mileage ?? null);
    const yr = Number(v.year) || existing?.year || new Date().getFullYear();

    const inputPhone = (v.phone || v.customerPhone || '').trim();
    const phoneToSave = inputPhone
      ? inputPhone
      : (existing?.phone || (existing as any)?.customerPhone || undefined);

    const notesPayload = JSON.stringify({
      notes: v.notes || null,
      mileage: mileageNum,
      customerName: v.customerName || existing?.customerName || null,
      phone: phoneToSave || null,
    });

    const updatedVehicle: Vehicle = {
      id,
      tenantId,
      customerId: v.customerId || existing?.customerId,
      customerName: v.customerName || existing?.customerName,
      phone: phoneToSave,
      customerPhone: phoneToSave,
      make: v.make || existing?.make || 'General',
      model: v.model || existing?.model || 'Vehicle',
      year: yr,
      licensePlate: plateToStore,
      vin: v.vin || existing?.vin,
      color: v.color || existing?.color,
      mileage: mileageNum != null ? mileageNum : undefined,
      notes: notesPayload,
      createdAt,
      updatedAt: now,
    };

    if (isSupabaseConfigured()) {
      try {
        await supabase.from('vehicles').upsert({
          id,
          tenant_id: tenantId,
          customer_id: updatedVehicle.customerId || null,
          make: updatedVehicle.make,
          model: updatedVehicle.model,
          year: String(updatedVehicle.year),
          license_plate: plateToStore,
          vin: updatedVehicle.vin || null,
          color: updatedVehicle.color || null,
          phone: phoneToSave || null,
          notes: notesPayload,
          created_at: createdAt,
          updated_at: now,
        });
      } catch (err) {
        try {
          await supabase.from('vehicles').upsert({
            id,
            tenant_id: tenantId,
            customer_id: updatedVehicle.customerId || null,
            make: updatedVehicle.make,
            model: updatedVehicle.model,
            year: String(updatedVehicle.year),
            license_plate: plateToStore,
            vin: updatedVehicle.vin || null,
            color: updatedVehicle.color || null,
            notes: notesPayload,
            created_at: createdAt,
            updated_at: now,
          });
        } catch (innerErr) {
          console.warn('[db] Supabase vehicle upsert error:', innerErr);
        }
      }
    }

    const db = await getDatabase();
    try {
      if (existing && !existing.id.startsWith('v-')) {
        try {
          await db.execute(
            `UPDATE vehicles SET customer_name = COALESCE(?, customer_name), make = COALESCE(?, make), model = COALESCE(?, model), mileage = COALESCE(?, mileage), phone = COALESCE(?, phone), notes = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`,
            [v.customerName || null, v.make || null, v.model || null, mileageNum, phoneToSave || null, notesPayload, now, id, tenantId]
          );
        } catch {
          await db.execute(
            `UPDATE vehicles SET customer_name = COALESCE(?, customer_name), make = COALESCE(?, make), model = COALESCE(?, model), mileage = COALESCE(?, mileage), notes = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`,
            [v.customerName || null, v.make || null, v.model || null, mileageNum, notesPayload, now, id, tenantId]
          );
        }
      } else {
        try {
          await db.execute(
            `INSERT INTO vehicles (id, tenant_id, customer_id, customer_name, make, model, year, license_plate, vin, color, mileage, phone, notes, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [id, tenantId, updatedVehicle.customerId || null, updatedVehicle.customerName || null, updatedVehicle.make, updatedVehicle.model, yr, plateToStore, updatedVehicle.vin || null, updatedVehicle.color || null, mileageNum, phoneToSave || null, notesPayload, createdAt, now]
          );
        } catch {
          await db.execute(
            `INSERT INTO vehicles (id, tenant_id, customer_id, customer_name, make, model, year, license_plate, vin, color, mileage, notes, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [id, tenantId, updatedVehicle.customerId || null, updatedVehicle.customerName || null, updatedVehicle.make, updatedVehicle.model, yr, plateToStore, updatedVehicle.vin || null, updatedVehicle.color || null, mileageNum, notesPayload, createdAt, now]
          );
        }
      }
    } catch (dbErr) {
      console.warn('[db] Local vehicle upsert error:', dbErr);
    }

    try {
      if (typeof window !== 'undefined') {
        const cacheKey = `genx:vehicles_cache:${tenantId}`;
        const raw = localStorage.getItem(cacheKey);
        const prev: Vehicle[] = raw ? JSON.parse(raw) : [];
        const targetNorm = normalizePlate(plateToStore);
        const next = [
          updatedVehicle,
          ...prev.filter(
            (item) => normalizePlate(item.licensePlate) !== targetNorm
          ),
        ];
        localStorage.setItem(cacheKey, JSON.stringify(next.slice(0, 500)));
        window.dispatchEvent(new CustomEvent('genx:vehicles-updated', { detail: { tenantId, vehicle: updatedVehicle } }));
      }
    } catch {}

    return updatedVehicle;
  },

  async getVehicleHistory(plate: string, tenantId = getCurrentTenantId()): Promise<{ vehicle: Vehicle | null; orders: POSOrder[] }> {
    const cleanPlate = (plate || '').trim().toUpperCase();
    const targetNorm = normalizePlate(cleanPlate);
    const vehicle = await this.findByPlate(cleanPlate, tenantId);
    const allOrders = await posOrderRepo.findAll(tenantId);

    const matchingOrders = allOrders.filter((o) => {
      if (vehicle?.id && !vehicle.id.startsWith('v-') && o.vehicleId === vehicle.id) return true;
      const oNorm = normalizePlate(o.vehiclePlateNumber);
      if (oNorm && targetNorm && oNorm === targetNorm) return true;
      if (o.notes) {
        const parsed = parseJsonSafe(o.notes);
        const nNorm = normalizePlate(parsed?.vehicle?.plateNumber || parsed?.vehicle?.regNo);
        if (nNorm && targetNorm && nNorm === targetNorm) return true;
      }
      return false;
    });

    // Legacy fallback: if no pos_orders matched (or to supplement missing pos_orders), check auto_care_invoices
    if (matchingOrders.length === 0 && vehicle) {
      try {
        const legacyOrders = await findLegacyInvoiceHistoryForVehicles([vehicle], matchingOrders, tenantId);
        matchingOrders.push(...legacyOrders);
      } catch (e) {
        console.warn('[db] Legacy invoice history fallback warning:', e);
      }
    }

    return {
      vehicle,
      orders: matchingOrders.sort((a, b) => b.createdAt - a.createdAt),
    };
  },
};

/**
 * Legacy fallback reader: maps historical auto_care_invoices & service_jobs
 * that are missing from pos_orders into POSOrder-shaped service records
 * (matched by vehicle_id, normalized plate in vehicle_info/notes, customer phone,
 * or customer_name + checkout timestamp within ±2 minutes).
 */
export async function findLegacyInvoiceHistoryForVehicles(
  vehicles: Vehicle[],
  existingPosOrders: POSOrder[],
  tenantId = getCurrentTenantId()
): Promise<POSOrder[]> {
  if (!vehicles.length) return [];

  const invoices = await invoiceRepo.findAll(tenantId);
  if (!invoices.length) return [];

  // Build quick indices
  const plateIndex = new Map<string, Vehicle>();
  const phoneIndex = new Map<string, Vehicle[]>();
  const nameIndex = new Map<string, Vehicle[]>();
  for (const v of vehicles) {
    const norm = normalizePlate(v.licensePlate);
    if (norm) plateIndex.set(norm, v);
    const ph = normalizePhoneDigits(v.phone || (v as any).customerPhone);
    if (ph) {
      if (!phoneIndex.has(ph)) phoneIndex.set(ph, []);
      phoneIndex.get(ph)!.push(v);
    }
    const cname = String(v.customerName || '').trim().toLowerCase();
    if (cname && cname !== 'walk-in customer') {
      if (!nameIndex.has(cname)) nameIndex.set(cname, []);
      nameIndex.get(cname)!.push(v);
    }
  }

  const syntheticOrders: POSOrder[] = [];

  for (const inv of invoices) {
    // Skip if already represented by an existing pos_order (same timestamp window ±15s & same total)
    const alreadyInPosOrders = existingPosOrders.some(
      (po) =>
        Math.abs(po.createdAt - inv.createdAt) <= 15_000 &&
        Math.abs(Number(po.total) - Number(inv.total)) < 0.01
    );
    if (alreadyInPosOrders) continue;

    const invRaw = inv as any;
    const vInfoObj = parseJsonSafe(invRaw.vehicleInfo ?? invRaw.vehicle_info);
    const notesObj = parseJsonSafe(inv.notes);
    const rawPlate =
      invRaw.vehiclePlateNumber ||
      vInfoObj?.plateNumber ||
      vInfoObj?.regNo ||
      notesObj?.vehicle?.plateNumber ||
      notesObj?.vehicle?.regNo ||
      '';
    const invNormPlate = normalizePlate(rawPlate);

    let matchedVehicle: Vehicle | undefined = invNormPlate ? plateIndex.get(invNormPlate) : undefined;

    if (!matchedVehicle && invRaw.vehicleId) {
      matchedVehicle = vehicles.find((v) => v.id === invRaw.vehicleId);
    }

    if (!matchedVehicle) {
      const ph = normalizePhoneDigits(invRaw.customerPhone ?? invRaw.customer_phone ?? notesObj?.phone);
      if (ph) {
        const candidates = phoneIndex.get(ph) || [];
        if (candidates.length === 1) {
          matchedVehicle = candidates[0];
        } else if (candidates.length > 1) {
          matchedVehicle = candidates.find(
            (v) => Math.abs(inv.createdAt - v.createdAt) <= 180_000
          );
        }
      }
    }

    if (!matchedVehicle) {
      const cname = String(inv.customerName || '').trim().toLowerCase();
      if (cname && cname !== 'walk-in customer') {
        const candidates = nameIndex.get(cname) || [];
        matchedVehicle = candidates.find(
          (v) => Math.abs(inv.createdAt - v.createdAt) <= 180_000
        );
      }
    }

    if (!matchedVehicle) continue;

    const numericInv = Number(String(inv.invoiceNumber || '').replace(/[^0-9]/g, '')) || 0;
    const mappedItems: POSOrderItem[] = Array.isArray(inv.items)
      ? inv.items.map((it: any, idx: number) => ({
          id: it.id ?? idx,
          name: String(it.name || 'Item'),
          price: Number(it.unitPrice ?? it.price ?? 0),
          quantity: Number(it.quantity ?? 1) || 1,
          type: it.type === 'service' ? 'service' : 'product',
        }))
      : [];

    syntheticOrders.push(
      sanitizePOSOrder({
        id: `legacy-inv-${inv.id}`,
        tenantId,
        orderNumber: numericInv || 1,
        status: String(inv.status || '').toLowerCase() === 'cancelled' ? 'CANCELLED' : 'PAID',
        customerName: inv.customerName || matchedVehicle.customerName,
        customerPhone: matchedVehicle.phone,
        phone: matchedVehicle.phone,
        customerId: inv.customerId,
        vehicleId: matchedVehicle.id,
        vehiclePlateNumber: matchedVehicle.licensePlate,
        vehicleMakeModel: `${matchedVehicle.make || ''} ${matchedVehicle.model || ''}`.trim() || undefined,
        vehicleMileage: vInfoObj?.mileage ?? notesObj?.vehicle?.mileage ?? matchedVehicle.mileage,
        paymentMethod: inv.paymentMethod || 'cash',
        subtotal: inv.subtotal,
        tax: inv.tax,
        total: inv.total,
        paidAmount: inv.total,
        items: mappedItems,
        notes: typeof notesObj?.notes === 'string' ? notesObj.notes : (inv.invoiceNumber ? `Legacy Invoice ${inv.invoiceNumber}` : undefined),
        createdAt: inv.createdAt,
        updatedAt: inv.updatedAt,
      })
    );
  }

  return syntheticOrders;
}

export const invoiceRepo = {
  async create(inv: Omit<AutoCareInvoice, 'id' | 'createdAt' | 'updatedAt'>): Promise<AutoCareInvoice> {
    const id = safeUUID();
    const now = Date.now();

    if (isSupabaseConfigured()) {
      try {
        const fullPayload: Record<string, any> = {
          id,
          tenant_id: inv.tenantId,
          invoice_number: inv.invoiceNumber,
          job_id: inv.jobId || null,
          job_number: inv.jobNumber || null,
          customer_id: inv.customerId || null,
          customer_name: inv.customerName,
          vehicle_summary: inv.vehicleSummary || null,
          items: JSON.stringify(inv.items),
          subtotal: inv.subtotal,
          discount: inv.discount,
          tax: inv.tax,
          total: inv.total,
          payment_method: inv.paymentMethod,
          status: inv.status,
          notes: inv.notes || null,
          created_at: now,
          updated_at: now,
        };

        const { error: invErr } = await supabase.from('auto_care_invoices').upsert(fullPayload);
        if (invErr) {
          // Fallback payload without columns that may not exist in live database
          const safePayload = {
            id,
            tenant_id: inv.tenantId,
            invoice_number: inv.invoiceNumber,
            job_id: inv.jobId || null,
            customer_name: inv.customerName,
            items: JSON.stringify(inv.items),
            subtotal: inv.subtotal,
            discount: inv.discount,
            tax: inv.tax,
            total: inv.total,
            payment_method: inv.paymentMethod,
            notes: inv.notes || null,
            created_at: now,
            updated_at: now,
          };
          await supabase.from('auto_care_invoices').upsert(safePayload);
        }
      } catch (err) {
        console.warn('[db] Supabase invoice create error:', err);
      }
    }

    const db = await getDatabase();
    await db.execute(
      `INSERT INTO auto_care_invoices (id, tenant_id, invoice_number, job_id, job_number, customer_id, customer_name, vehicle_summary, items, subtotal, discount, tax, total, payment_method, status, notes, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, inv.tenantId, inv.invoiceNumber, inv.jobId||null, inv.jobNumber||null,
       inv.customerId||null, inv.customerName, inv.vehicleSummary||null,
       JSON.stringify(inv.items), inv.subtotal, inv.discount, inv.tax, inv.total,
       inv.paymentMethod, inv.status, inv.notes||null, now, now]
    );

    return {
      id,
      tenantId: inv.tenantId,
      invoiceNumber: inv.invoiceNumber,
      jobId: inv.jobId,
      jobNumber: inv.jobNumber,
      customerId: inv.customerId,
      customerName: inv.customerName,
      vehicleSummary: inv.vehicleSummary,
      items: inv.items,
      subtotal: inv.subtotal,
      discount: inv.discount,
      tax: inv.tax,
      total: inv.total,
      paymentMethod: inv.paymentMethod,
      status: inv.status,
      notes: inv.notes,
      createdAt: now,
      updatedAt: now,
    };
  },

  async nextInvoiceNumber(tenantId = getCurrentTenantId()): Promise<string> {
    if (isSupabaseConfigured()) {
      try {
        const { count } = await supabase
          .from('auto_care_invoices')
          .select('*', { count: 'exact', head: true })
          .eq('tenant_id', tenantId);

        const n = (count || 0) + 1;
        return `INV-${String(n).padStart(4, '0')}`;
      } catch (err) {
        console.warn('[db] Supabase nextInvoiceNumber error:', err);
      }
    }

    const db = await getDatabase();
    const rows = await db.select<any[]>('SELECT COUNT(*) as count FROM auto_care_invoices WHERE tenant_id = ?', [tenantId]);
    const n = (rows[0]?.count || 0) + 1;
    return `INV-${String(n).padStart(4, '0')}`;
  },

  async findAll(tenantId = getCurrentTenantId()): Promise<AutoCareInvoice[]> {
    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await fetchAllFromSupabase('auto_care_invoices', tenantId, 'created_at', false);

        if (!error && data) {
          return data.map(mapInvoice);
        }
      } catch (err) {
        console.warn('[db] Supabase invoices findAll error:', err);
      }
    }

    const db = await getDatabase();
    const rows = await db.select<any[]>('SELECT * FROM auto_care_invoices WHERE tenant_id = ? ORDER BY created_at DESC', [tenantId]);
    return rows.map(mapInvoice);
  },
};

// ─── POSSale helper ────────────────────────────────────────────────────────────
export interface POSSaleInput {
  items: { name: string; quantity: number; price: number }[];
  subtotal: number;
  tax: number;
  total: number;
  paymentMethod: 'cash' | 'card' | 'mobile' | 'credit';
  customerName?: string;
  customerId?: string;
  notes?: string;
}

export async function completePOSSale(
  input: POSSaleInput
): Promise<AutoCareInvoice> {
  if (input.paymentMethod === 'credit' && !input.customerName) {
    throw new Error('Customer name is required for credit sales.');
  }

  const tenantId = getCurrentTenantId();
  const now = Date.now();
  const invoiceNumber = await invoiceRepo.nextInvoiceNumber(tenantId);

  const invoiceItems: ServiceJobItem[] = input.items.map((item) => ({
    id: safeUUID(),
    jobId: '',
    type: 'part' as const,
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.price,
    discount: 0,
    tax: 0,
    total: item.price * item.quantity,
    createdAt: now,
  }));

  const status: AutoCareInvoice['status'] =
    input.paymentMethod === 'credit' ? ('credit' as any) : 'paid';

  return await invoiceRepo.create({
    tenantId,
    invoiceNumber,
    jobId: undefined,
    jobNumber: undefined,
    customerId: input.customerId,
    customerName: input.customerName ?? 'Walk-in Customer',
    vehicleSummary: undefined,
    items: invoiceItems,
    subtotal: input.subtotal,
    discount: 0,
    tax: input.tax,
    total: input.total,
    paymentMethod: input.paymentMethod,
    status,
    notes: input.notes,
  });
}

// ─── Backfill Vehicle Phone Numbers ──────────────────────────────────────────
/**
 * Safe, idempotent one-time backfill:
 * For all old orders where phone exists but vehicle.phone is empty,
 * copy phone from order -> vehicle where Reg No matches.
 * - Do NOT overwrite existing vehicle phone if it already has a value.
 * - Do NOT create duplicate vehicles.
 * - Log how many records were updated.
 */
export async function backfillVehiclePhoneFromOrders(
  tenantId = getCurrentTenantId()
): Promise<{ updatedCount: number }> {
  let updatedCount = 0;
  try {
    const [vehicles, orders] = await Promise.all([
      vehicleRepo.findAll(tenantId),
      posOrderRepo.findAll(tenantId),
    ]);

    // Build plate -> phone map from orders
    const plateToPhone = new Map<string, string>();
    const customerNameToPhone = new Map<string, string>();

    for (const ord of orders) {
      let phone = (ord.customerPhone || ord.phone || '').trim();
      let plate = (ord.vehiclePlateNumber || '').trim().toUpperCase();

      if (ord.notes) {
        try {
          const parsed = typeof ord.notes === 'string' ? JSON.parse(ord.notes) : ord.notes;
          if (!plate && (parsed?.vehicle?.plateNumber || parsed?.vehicle?.regNo)) {
            plate = String(parsed.vehicle.plateNumber || parsed.vehicle.regNo).trim().toUpperCase();
          }
          if (!phone && (parsed?.customerPhone || parsed?.phone || parsed?.vehicle?.phone)) {
            phone = String(parsed.customerPhone || parsed.phone || parsed.vehicle.phone).trim();
          }
        } catch {}
      }

      if (phone) {
        const normPlate = normalizePlate(plate);
        if (normPlate && !plateToPhone.has(normPlate)) {
          plateToPhone.set(normPlate, phone);
        }
        if (ord.customerName && ord.customerName.trim() && ord.customerName !== 'Walk-in Customer') {
          const cName = ord.customerName.trim().toLowerCase();
          if (!customerNameToPhone.has(cName)) {
            customerNameToPhone.set(cName, phone);
          }
        }
      }
    }

    // Also look up registered customers in case phone was saved there
    try {
      const { customerRepo } = await import('./db');
      const customers = await customerRepo.findAll(tenantId);
      for (const c of customers) {
        if (c.phone && c.phone.trim() && c.name && c.name.trim()) {
          const cName = c.name.trim().toLowerCase();
          if (!customerNameToPhone.has(cName)) {
            customerNameToPhone.set(cName, c.phone.trim());
          }
        }
      }
    } catch {}

    // Update vehicles where phone is currently missing
    for (const v of vehicles) {
      if (isShadowPhoneVehicle(v) || looksLikePhoneNumber(v.licensePlate)) {
        continue; // Never propagate or re-upsert phone-as-plate shadow rows
      }
      if (v.phone && v.phone.trim().length > 0) {
        continue; // Do NOT overwrite existing vehicle phone if it already has a value
      }

      const normPlate = normalizePlate(v.licensePlate);
      let foundPhone = normPlate ? plateToPhone.get(normPlate) : undefined;

      if (!foundPhone && v.customerName && v.customerName.trim() !== 'Walk-in Customer') {
        foundPhone = customerNameToPhone.get(v.customerName.trim().toLowerCase());
      }

      if (foundPhone && foundPhone.trim().length > 0) {
        await vehicleRepo.upsertByPlate({
          ...v,
          phone: foundPhone.trim(),
        });
        updatedCount++;
      }
    }

    if (updatedCount > 0) {
      console.log(`[AutoCare Backfill] Completed. Updated ${updatedCount} vehicle(s) with phone numbers.`);
    }
  } catch (err) {
    console.warn('[AutoCare Backfill] Backfill error:', err);
  }

  return { updatedCount };
}
