/**
 * Isolated Vendor Payments Ledger Repository — ONLY for brbarbequecenter@gmail.com
 *
 * STRICT RULES:
 * - Refuses to read or write for any email other than brbarbequecenter@gmail.com.
 * - Uses dedicated Supabase tables:
 *     public.barbecue_center_vendors
 *     public.barbecue_center_vendor_ledger_entries
 * - Includes automatic localStorage fallback so every flow works permanently
 *   even before running the SQL migration in Supabase.
 */

import { supabase, isSupabaseConfigured } from './supabase';
import { BARBECUE_CENTER_EMAIL } from '@/config/barbecueItems';

export const VENDOR_CATEGORIES = [
  'Chicken',
  'Meat',
  'Sabzi',
  'Grocery',
  'Dairy',
  'Spices / Masala',
  'Oil / Ghee',
  'Coal / Gas',
  'Packaging',
  'Bakery / Tandoor',
  'Other',
] as const;

export const VENDOR_PAYMENT_METHODS = [
  'Cash',
  'Bank Transfer',
  'JazzCash',
  'EasyPaisa',
] as const;

export type VendorCategory = (typeof VENDOR_CATEGORIES)[number];
export type VendorPaymentMethod = (typeof VENDOR_PAYMENT_METHODS)[number];
export type VendorLedgerEntryType = 'purchase' | 'payment';

export interface BbqVendor {
  id: string;
  user_email: string;
  name: string;
  phone: string;
  address: string;
  category: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface BbqVendorLedgerEntry {
  id: string;
  user_email: string;
  vendor_id: string;
  entry_type: VendorLedgerEntryType;
  entry_date: string; // YYYY-MM-DD
  item_name: string;
  quantity: number;
  rate: number;
  amount: number;
  invoice_no: string;
  payment_method: string;
  reference_no: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ComputedLedgerRow extends BbqVendorLedgerEntry {
  purchase_amount: number;
  payment_amount: number;
  running_balance: number;
}

const STORAGE_VENDORS_KEY = 'genx:bbq_vendors_v1';
const STORAGE_LEDGER_KEY = 'genx:bbq_vendor_ledger_v1';

function isAuthorized(email: string | null | undefined): boolean {
  return Boolean(email && email.trim().toLowerCase() === BARBECUE_CENTER_EMAIL);
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function readLocal<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(key: string, items: T[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

function isTableMissing(err: { message?: string; code?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache') ||
    msg.includes('could not find the table')
  );
}

/**
 * Pure helper: sorts vendor ledger entries chronologically and computes running balance.
 * Purchase (debit) adds to payable balance; Payment (credit) subtracts from payable balance.
 */
export function computeVendorLedger(entries: BbqVendorLedgerEntry[]): {
  rows: ComputedLedgerRow[];
  totalPurchase: number;
  totalPaid: number;
  balance: number;
} {
  const sorted = [...entries].sort((a, b) => {
    const dateCmp = String(a.entry_date || '').localeCompare(String(b.entry_date || ''));
    if (dateCmp !== 0) return dateCmp;
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  });

  let running = 0;
  let totalPurchase = 0;
  let totalPaid = 0;

  const rows: ComputedLedgerRow[] = sorted.map((entry) => {
    const amt = Number(entry.amount) || 0;
    const purchase_amount = entry.entry_type === 'purchase' ? amt : 0;
    const payment_amount = entry.entry_type === 'payment' ? amt : 0;
    totalPurchase += purchase_amount;
    totalPaid += payment_amount;
    running += purchase_amount - payment_amount;
    return {
      ...entry,
      purchase_amount,
      payment_amount,
      running_balance: Number(running.toFixed(2)),
    };
  });

  return {
    rows,
    totalPurchase: Number(totalPurchase.toFixed(2)),
    totalPaid: Number(totalPaid.toFixed(2)),
    balance: Number(running.toFixed(2)),
  };
}

// ── Vendor CRUD ───────────────────────────────────────────────────────────────

export async function listBbqVendors(email: string | null | undefined): Promise<BbqVendor[]> {
  if (!isAuthorized(email)) return [];

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('barbecue_center_vendors')
        .select('*')
        .eq('user_email', BARBECUE_CENTER_EMAIL)
        .order('created_at', { ascending: false });

      if (!error && data) {
        const rows = data as BbqVendor[];
        writeLocal(STORAGE_VENDORS_KEY, rows);
        return rows;
      }
      if (error && !isTableMissing(error)) {
        console.warn('[bbq-vendors] Supabase list warning:', error.message);
      }
    } catch {
      // fall back to local
    }
  }

  return readLocal<BbqVendor>(STORAGE_VENDORS_KEY).filter(
    (v) => v.user_email === BARBECUE_CENTER_EMAIL
  );
}

export async function saveBbqVendor(
  email: string | null | undefined,
  input: Omit<BbqVendor, 'id' | 'user_email' | 'created_at' | 'updated_at'> & { id?: string }
): Promise<BbqVendor> {
  if (!isAuthorized(email)) {
    throw new Error('Unauthorized account for Vendor Payments Ledger.');
  }

  const now = new Date().toISOString();
  const existingLocal = readLocal<BbqVendor>(STORAGE_VENDORS_KEY);
  const existing = input.id ? existingLocal.find((v) => v.id === input.id) : undefined;

  const record: BbqVendor = {
    id: input.id || makeId('vendor'),
    user_email: BARBECUE_CENTER_EMAIL,
    name: input.name.trim(),
    phone: input.phone.trim(),
    address: input.address.trim(),
    category: input.category.trim() || 'Grocery',
    notes: input.notes.trim(),
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  const nextLocal = existing
    ? existingLocal.map((v) => (v.id === record.id ? record : v))
    : [record, ...existingLocal];
  writeLocal(STORAGE_VENDORS_KEY, nextLocal);

  if (isSupabaseConfigured()) {
    try {
      const { error } = await supabase
        .from('barbecue_center_vendors')
        .upsert(record, { onConflict: 'id' });
      if (error && !isTableMissing(error)) {
        console.warn('[bbq-vendors] Supabase upsert warning:', error.message);
      }
    } catch {
      // keep local copy
    }
  }

  return record;
}

export async function deleteBbqVendor(
  email: string | null | undefined,
  vendorId: string
): Promise<void> {
  if (!isAuthorized(email)) return;

  writeLocal(
    STORAGE_VENDORS_KEY,
    readLocal<BbqVendor>(STORAGE_VENDORS_KEY).filter((v) => v.id !== vendorId)
  );
  writeLocal(
    STORAGE_LEDGER_KEY,
    readLocal<BbqVendorLedgerEntry>(STORAGE_LEDGER_KEY).filter((e) => e.vendor_id !== vendorId)
  );

  if (isSupabaseConfigured()) {
    try {
      const { error } = await supabase
        .from('barbecue_center_vendors')
        .delete()
        .eq('id', vendorId)
        .eq('user_email', BARBECUE_CENTER_EMAIL);
      if (error && !isTableMissing(error)) {
        console.warn('[bbq-vendors] Supabase delete warning:', error.message);
      }
    } catch {
      // local already cleaned
    }
  }
}

// ── Ledger Entries CRUD ───────────────────────────────────────────────────────

export async function listBbqVendorLedgerEntries(
  email: string | null | undefined
): Promise<BbqVendorLedgerEntry[]> {
  if (!isAuthorized(email)) return [];

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('barbecue_center_vendor_ledger_entries')
        .select('*')
        .eq('user_email', BARBECUE_CENTER_EMAIL)
        .order('entry_date', { ascending: true });

      if (!error && data) {
        const rows = (data as BbqVendorLedgerEntry[]).map((r) => ({
          ...r,
          quantity: Number(r.quantity) || 0,
          rate: Number(r.rate) || 0,
          amount: Number(r.amount) || 0,
        }));
        writeLocal(STORAGE_LEDGER_KEY, rows);
        return rows;
      }
      if (error && !isTableMissing(error)) {
        console.warn('[bbq-vendors] Supabase ledger list warning:', error.message);
      }
    } catch {
      // fallback to local
    }
  }

  return readLocal<BbqVendorLedgerEntry>(STORAGE_LEDGER_KEY).filter(
    (e) => e.user_email === BARBECUE_CENTER_EMAIL
  );
}

export async function saveBbqVendorLedgerEntry(
  email: string | null | undefined,
  input: Omit<BbqVendorLedgerEntry, 'id' | 'user_email' | 'created_at' | 'updated_at'> & {
    id?: string;
  }
): Promise<BbqVendorLedgerEntry> {
  if (!isAuthorized(email)) {
    throw new Error('Unauthorized account for Vendor Payments Ledger.');
  }

  const now = new Date().toISOString();
  const existingLocal = readLocal<BbqVendorLedgerEntry>(STORAGE_LEDGER_KEY);
  const existing = input.id ? existingLocal.find((e) => e.id === input.id) : undefined;

  const qty = Number(input.quantity) || 0;
  const rate = Number(input.rate) || 0;
  const amount =
    input.entry_type === 'purchase' && input.amount <= 0 && qty > 0 && rate > 0
      ? Number((qty * rate).toFixed(2))
      : Number(input.amount) || 0;

  const record: BbqVendorLedgerEntry = {
    id: input.id || makeId(input.entry_type === 'purchase' ? 'pur' : 'pay'),
    user_email: BARBECUE_CENTER_EMAIL,
    vendor_id: input.vendor_id,
    entry_type: input.entry_type,
    entry_date: input.entry_date || new Date().toISOString().slice(0, 10),
    item_name: input.item_name.trim(),
    quantity: input.entry_type === 'purchase' ? qty : 0,
    rate: input.entry_type === 'purchase' ? rate : 0,
    amount,
    invoice_no: input.invoice_no.trim(),
    payment_method: input.entry_type === 'payment' ? input.payment_method.trim() || 'Cash' : '',
    reference_no: input.reference_no.trim(),
    notes: input.notes.trim(),
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  const nextLocal = existing
    ? existingLocal.map((e) => (e.id === record.id ? record : e))
    : [...existingLocal, record];
  writeLocal(STORAGE_LEDGER_KEY, nextLocal);

  if (isSupabaseConfigured()) {
    try {
      const { error } = await supabase
        .from('barbecue_center_vendor_ledger_entries')
        .upsert(record, { onConflict: 'id' });
      if (error && !isTableMissing(error)) {
        console.warn('[bbq-vendors] Supabase ledger upsert warning:', error.message);
      }
    } catch {
      // keep local copy
    }
  }

  return record;
}

export async function deleteBbqVendorLedgerEntry(
  email: string | null | undefined,
  entryId: string
): Promise<void> {
  if (!isAuthorized(email)) return;

  writeLocal(
    STORAGE_LEDGER_KEY,
    readLocal<BbqVendorLedgerEntry>(STORAGE_LEDGER_KEY).filter((e) => e.id !== entryId)
  );

  if (isSupabaseConfigured()) {
    try {
      const { error } = await supabase
        .from('barbecue_center_vendor_ledger_entries')
        .delete()
        .eq('id', entryId)
        .eq('user_email', BARBECUE_CENTER_EMAIL);
      if (error && !isTableMissing(error)) {
        console.warn('[bbq-vendors] Supabase ledger delete warning:', error.message);
      }
    } catch {
      // local cleaned
    }
  }
}
