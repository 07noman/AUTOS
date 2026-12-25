/**
 * Isolated Business Model Vendor Payments Ledger Store
 *
 * STRICT ISOLATION:
 * - Scoped per logged-in user ID inside localStorage (never touches global DB tables).
 * - Separate from Barbecue Center ledger and completely separate from Pharmacy / other models.
 * - Supports Opening Balance, Debit (Bill/Purchase), Credit (Payment Paid),
 *   chronological Running Balance, and Date Range (From -> To) filtering.
 */

export interface BizVendor {
  id: string;
  name: string;
  phone: string;
  address: string;
  openingBalance: number;
  createdAt: string;
  updatedAt: string;
}

export interface BizLedgerEntry {
  id: string;
  vendorId: string;
  date: string; // YYYY-MM-DD
  document: string;
  description: string;
  debit: number;
  credit: number;
  createdAt: string;
  updatedAt: string;
}

export interface BizLedgerHeaderConfig {
  businessName: string;
  businessAddress: string;
}

export interface ComputedStatementRow extends BizLedgerEntry {
  balance: number;
}

export interface AccountLedgerStatement {
  openingBalance: number;
  rows: ComputedStatementRow[];
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
}

function safeScope(userScope: string | null | undefined): string {
  const s = (userScope || 'default').trim().toLowerCase().replace(/[^a-z0-9@._-]/g, '_');
  return s || 'default';
}

function vendorsKey(scope: string): string {
  return `genx:biz_vl_vendors_v1:${safeScope(scope)}`;
}

function entriesKey(scope: string): string {
  return `genx:biz_vl_entries_v1:${safeScope(scope)}`;
}

function headerKey(scope: string): string {
  return `genx:biz_vl_header_v1:${safeScope(scope)}`;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

// ── Header Config (Business Name & Address) ───────────────────────────────────

export function loadBizLedgerHeader(
  userScope: string | null | undefined,
  defaultName = 'Business Name'
): BizLedgerHeaderConfig {
  const saved = readJson<Partial<BizLedgerHeaderConfig>>(headerKey(userScope || ''), {});
  return {
    businessName: (saved.businessName || '').trim() || defaultName,
    businessAddress: (saved.businessAddress || '').trim(),
  };
}

export function saveBizLedgerHeader(
  userScope: string | null | undefined,
  config: BizLedgerHeaderConfig
): BizLedgerHeaderConfig {
  const clean: BizLedgerHeaderConfig = {
    businessName: config.businessName.trim() || 'Business Name',
    businessAddress: config.businessAddress.trim(),
  };
  writeJson(headerKey(userScope || ''), clean);
  return clean;
}

// ── Vendors CRUD ──────────────────────────────────────────────────────────────

export function loadBizVendors(userScope: string | null | undefined): BizVendor[] {
  const list = readJson<BizVendor[]>(vendorsKey(userScope || ''), []);
  return Array.isArray(list) ? list : [];
}

export function saveBizVendor(
  userScope: string | null | undefined,
  input: {
    id?: string;
    name: string;
    phone: string;
    address: string;
    openingBalance: number;
  }
): BizVendor[] {
  const list = loadBizVendors(userScope);
  const now = new Date().toISOString();
  const existing = input.id ? list.find((v) => v.id === input.id) : undefined;

  const record: BizVendor = {
    id: input.id || makeId('bv'),
    name: input.name.trim(),
    phone: input.phone.trim(),
    address: input.address.trim(),
    openingBalance: Number(input.openingBalance) || 0,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  const next = existing
    ? list.map((v) => (v.id === record.id ? record : v))
    : [record, ...list];
  writeJson(vendorsKey(userScope || ''), next);
  return next;
}

export function deleteBizVendor(
  userScope: string | null | undefined,
  vendorId: string
): { vendors: BizVendor[]; entries: BizLedgerEntry[] } {
  const vendors = loadBizVendors(userScope).filter((v) => v.id !== vendorId);
  const entries = loadBizLedgerEntries(userScope).filter((e) => e.vendorId !== vendorId);
  writeJson(vendorsKey(userScope || ''), vendors);
  writeJson(entriesKey(userScope || ''), entries);
  return { vendors, entries };
}

// ── Entries CRUD ──────────────────────────────────────────────────────────────

export function loadBizLedgerEntries(userScope: string | null | undefined): BizLedgerEntry[] {
  const list = readJson<BizLedgerEntry[]>(entriesKey(userScope || ''), []);
  return Array.isArray(list) ? list : [];
}

export function saveBizLedgerEntry(
  userScope: string | null | undefined,
  input: {
    id?: string;
    vendorId: string;
    date: string;
    document: string;
    description: string;
    debit: number;
    credit: number;
  }
): BizLedgerEntry[] {
  const list = loadBizLedgerEntries(userScope);
  const now = new Date().toISOString();
  const existing = input.id ? list.find((e) => e.id === input.id) : undefined;

  const record: BizLedgerEntry = {
    id: input.id || makeId('be'),
    vendorId: input.vendorId,
    date: input.date || new Date().toISOString().slice(0, 10),
    document: input.document.trim(),
    description: input.description.trim(),
    debit: Number(input.debit) || 0,
    credit: Number(input.credit) || 0,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  const next = existing
    ? list.map((e) => (e.id === record.id ? record : e))
    : [...list, record];
  writeJson(entriesKey(userScope || ''), next);
  return next;
}

export function deleteBizLedgerEntry(
  userScope: string | null | undefined,
  entryId: string
): BizLedgerEntry[] {
  const next = loadBizLedgerEntries(userScope).filter((e) => e.id !== entryId);
  writeJson(entriesKey(userScope || ''), next);
  return next;
}

// ── Statement Calculation (Date-Wise Running Balance) ─────────────────────────

export function buildAccountLedgerStatement(
  vendor: BizVendor,
  allEntries: BizLedgerEntry[],
  fromDate = '',
  toDate = ''
): AccountLedgerStatement {
  const vendorEntries = allEntries
    .filter((e) => e.vendorId === vendor.id)
    .sort((a, b) => {
      const d = String(a.date || '').localeCompare(String(b.date || ''));
      if (d !== 0) return d;
      return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });

  let effectiveOpening = Number(vendor.openingBalance) || 0;
  const inRange: BizLedgerEntry[] = [];

  for (const e of vendorEntries) {
    if (fromDate && e.date < fromDate) {
      effectiveOpening += (Number(e.debit) || 0) - (Number(e.credit) || 0);
      continue;
    }
    if (toDate && e.date > toDate) {
      continue;
    }
    inRange.push(e);
  }

  let running = effectiveOpening;
  let totalDebit = 0;
  let totalCredit = 0;

  const rows: ComputedStatementRow[] = inRange.map((e) => {
    const debit = Number(e.debit) || 0;
    const credit = Number(e.credit) || 0;
    totalDebit += debit;
    totalCredit += credit;
    running += debit - credit;
    return {
      ...e,
      debit,
      credit,
      balance: Number(running.toFixed(2)),
    };
  });

  return {
    openingBalance: Number(effectiveOpening.toFixed(2)),
    rows,
    totalDebit: Number(totalDebit.toFixed(2)),
    totalCredit: Number(totalCredit.toFixed(2)),
    closingBalance: Number(running.toFixed(2)),
  };
}
