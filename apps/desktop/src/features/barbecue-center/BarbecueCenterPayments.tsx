/**
 * BarbecueCenterPayments — Vendor Payments Ledger System (Khata)
 * STRICTLY ISOLATED for brbarbequecenter@gmail.com ONLY.
 *
 * Complete end-to-end flow:
 * 1. Add Vendor / Party (Name, Phone, Address, Category)
 * 2. Add Saman / Purchase Entry (Debit — adds to payable balance)
 * 3. Add Payment Entry (Credit — subtracts from payable balance)
 * 4. Open any Vendor Ledger (Khata) with auto-calculated Running Balance
 * 5. Edit / Delete any entry with instant balance recalculation
 * 6. Overall Payments Dashboard with Date filters (All / Today / Week / Month / Custom)
 * 7. Print / Export Ledger PDF for any Vendor
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowDownCircle,
  ArrowUpCircle,
  BookOpen,
  CheckCircle2,
  Edit2,
  MapPin,
  Phone,
  Plus,
  Printer,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { BARBECUE_CENTER_META } from '@/config/barbecueItems';
import {
  VENDOR_CATEGORIES,
  VENDOR_PAYMENT_METHODS,
  computeVendorLedger,
  deleteBbqVendor,
  deleteBbqVendorLedgerEntry,
  listBbqVendorLedgerEntries,
  listBbqVendors,
  saveBbqVendor,
  saveBbqVendorLedgerEntry,
  type BbqVendor,
  type BbqVendorLedgerEntry,
  type ComputedLedgerRow,
  type VendorLedgerEntryType,
} from '@/lib/barbecueCenterVendors';

type DateFilterPreset = 'all' | 'today' | 'week' | 'month' | 'custom';

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function getStartOfWeekIso(): string {
  const d = new Date();
  const day = d.getDay(); // 0=Sun
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function getStartOfMonthIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function fmtRs(val: number): string {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return 'Rs 0';
  return `Rs ${Math.round(n).toLocaleString('en-PK')}`;
}

function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function printVendorLedgerPdf(
  vendor: BbqVendor,
  rows: ComputedLedgerRow[],
  summary: { totalPurchase: number; totalPaid: number; balance: number },
  dateLabel: string
) {
  const bodyRows =
    rows.length === 0
      ? `<tr><td colspan="5" style="text-align:center;padding:16px;color:#666;">No ledger entries for selected period</td></tr>`
      : rows
          .map((r) => {
            const desc =
              r.entry_type === 'purchase'
                ? `${escapeHtml(r.item_name || 'Purchase')}${
                    r.quantity > 0 ? ` (${r.quantity} × ${r.rate})` : ''
                  }${r.invoice_no ? ` [Bill #${escapeHtml(r.invoice_no)}]` : ''}${
                    r.notes ? ` — ${escapeHtml(r.notes)}` : ''
                  }`
                : `Payment (${escapeHtml(r.payment_method || 'Cash')})${
                    r.reference_no ? ` [Ref: ${escapeHtml(r.reference_no)}]` : ''
                  }${r.notes ? ` — ${escapeHtml(r.notes)}` : ''}`;
            return `<tr>
              <td>${escapeHtml(r.entry_date)}</td>
              <td>${desc}</td>
              <td style="text-align:right;color:#b91c1c;font-weight:bold;">${
                r.purchase_amount > 0 ? fmtRs(r.purchase_amount) : '-'
              }</td>
              <td style="text-align:right;color:#047857;font-weight:bold;">${
                r.payment_amount > 0 ? fmtRs(r.payment_amount) : '-'
              }</td>
              <td style="text-align:right;font-weight:bold;">${fmtRs(r.running_balance)}</td>
            </tr>`;
          })
          .join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Vendor Ledger - ${escapeHtml(vendor.name)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 0; }
    .hdr { border-bottom: 2.5px solid #c00000; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: flex-end; }
    .hdr h1 { margin: 0; color: #c00000; font-size: 20px; }
    .hdr p { margin: 2px 0 0; font-size: 11px; color: #555; }
    .vendor-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px; font-size: 12px; }
    .kpis { display: flex; gap: 10px; margin-bottom: 12px; }
    .kpi { flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; text-align: center; }
    .kpi .lbl { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: bold; }
    .kpi .val { font-size: 15px; font-weight: 900; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { background: #c00000; color: #fff; padding: 7px 6px; border: 1px solid #c00000; text-align: left; }
    td { padding: 6px; border: 1px solid #cbd5e1; vertical-align: top; }
    tr:nth-child(even) td { background: #f8fafc; }
    .footer { margin-top: 24px; display: flex; justify-content: space-between; font-size: 11px; color: #444; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <h1>${escapeHtml(BARBECUE_CENTER_META.businessNameTop)} ${escapeHtml(BARBECUE_CENTER_META.businessNameSub)}</h1>
      <p>Vendor / Party Ledger Statement (Khata) • ${escapeHtml(BARBECUE_CENTER_META.contactNo)}</p>
    </div>
    <div style="text-align:right;font-size:11px;color:#444;">
      <div><strong>Period:</strong> ${escapeHtml(dateLabel)}</div>
      <div><strong>Printed:</strong> ${escapeHtml(todayIso())}</div>
    </div>
  </div>

  <div class="vendor-box">
    <strong>Party Name:</strong> ${escapeHtml(vendor.name)} &nbsp;|&nbsp;
    <strong>Category:</strong> ${escapeHtml(vendor.category)} &nbsp;|&nbsp;
    <strong>Phone:</strong> ${escapeHtml(vendor.phone || 'N/A')} &nbsp;|&nbsp;
    <strong>Address:</strong> ${escapeHtml(vendor.address || 'N/A')}
  </div>

  <div class="kpis">
    <div class="kpi"><div class="lbl">Total Purchase (Saman)</div><div class="val" style="color:#b91c1c;">${fmtRs(summary.totalPurchase)}</div></div>
    <div class="kpi"><div class="lbl">Total Payment Done</div><div class="val" style="color:#047857;">${fmtRs(summary.totalPaid)}</div></div>
    <div class="kpi"><div class="lbl">Remaining Baqaya</div><div class="val" style="color:#c00000;">${fmtRs(summary.balance)}</div></div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:13%;">Date</th>
        <th style="width:42%;">Description</th>
        <th style="width:15%;text-align:right;">Purchase (Debit)</th>
        <th style="width:15%;text-align:right;">Paid (Credit)</th>
        <th style="width:15%;text-align:right;">Balance</th>
      </tr>
    </thead>
    <tbody>${bodyRows}</tbody>
  </table>

  <div class="footer">
    <div>Prepared by: _____________________</div>
    <div>Party Signature: _____________________</div>
  </div>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=900,height=950');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch {
        // ignore
      }
    }, 300);
    return;
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => iframe.remove(), 2000);
    }
  }, 400);
}

interface VendorFormState {
  id?: string;
  name: string;
  phone: string;
  address: string;
  category: string;
  notes: string;
}

const EMPTY_VENDOR_FORM: VendorFormState = {
  name: '',
  phone: '',
  address: '',
  category: 'Chicken',
  notes: '',
};

interface EntryFormState {
  id?: string;
  vendor_id: string;
  entry_type: VendorLedgerEntryType;
  entry_date: string;
  item_name: string;
  quantity: string;
  rate: string;
  amount: string;
  invoice_no: string;
  payment_method: string;
  reference_no: string;
  notes: string;
}

export function BarbecueCenterPayments() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const email = user?.email ?? '';

  const [vendors, setVendors] = useState<BbqVendor[]>([]);
  const [entries, setEntries] = useState<BbqVendorLedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Active vendor for per-vendor Ledger view (null = Overall Dashboard)
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('All');
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('all');
  const [customFrom, setCustomFrom] = useState(getStartOfMonthIso());
  const [customTo, setCustomTo] = useState(todayIso());

  // Modals
  const [showVendorModal, setShowVendorModal] = useState(false);
  const [vendorForm, setVendorForm] = useState<VendorFormState>(EMPTY_VENDOR_FORM);
  const [savingVendor, setSavingVendor] = useState(false);

  const [showEntryModal, setShowEntryModal] = useState(false);
  const [entryForm, setEntryForm] = useState<EntryFormState | null>(null);
  const [savingEntry, setSavingEntry] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const reloadAll = async () => {
    setLoading(true);
    try {
      const [v, e] = await Promise.all([
        listBbqVendors(email),
        listBbqVendorLedgerEntries(email),
      ]);
      setVendors(v);
      setEntries(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reloadAll();
  }, [email]);

  // Date filter range helper
  const dateRange = useMemo(() => {
    const today = todayIso();
    if (datePreset === 'today') return { from: today, to: today, label: `Today (${today})` };
    if (datePreset === 'week')
      return { from: getStartOfWeekIso(), to: today, label: `This Week (${getStartOfWeekIso()} to ${today})` };
    if (datePreset === 'month')
      return { from: getStartOfMonthIso(), to: today, label: `This Month (${getStartOfMonthIso()} to ${today})` };
    if (datePreset === 'custom')
      return { from: customFrom, to: customTo, label: `${customFrom || '...'} to ${customTo || '...'}` };
    return { from: '', to: '', label: 'All Time' };
  }, [datePreset, customFrom, customTo]);

  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      if (dateRange.from && e.entry_date < dateRange.from) return false;
      if (dateRange.to && e.entry_date > dateRange.to) return false;
      return true;
    });
  }, [entries, dateRange]);

  // Overall vendor summaries
  const vendorStatsMap = useMemo(() => {
    const map = new Map<string, { totalPurchase: number; totalPaid: number; balance: number; count: number }>();
    for (const v of vendors) {
      const vEntries = filteredEntries.filter((e) => e.vendor_id === v.id);
      const calc = computeVendorLedger(vEntries);
      map.set(v.id, {
        totalPurchase: calc.totalPurchase,
        totalPaid: calc.totalPaid,
        balance: calc.balance,
        count: vEntries.length,
      });
    }
    return map;
  }, [vendors, filteredEntries]);

  const overallTotals = useMemo(() => {
    let totalPurchase = 0;
    let totalPaid = 0;
    let totalBalance = 0;
    for (const st of vendorStatsMap.values()) {
      totalPurchase += st.totalPurchase;
      totalPaid += st.totalPaid;
      totalBalance += st.balance;
    }
    return { totalPurchase, totalPaid, totalBalance };
  }, [vendorStatsMap]);

  const filteredVendors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vendors.filter((v) => {
      if (q) {
        const hit =
          v.name.toLowerCase().includes(q) ||
          v.phone.toLowerCase().includes(q) ||
          v.category.toLowerCase().includes(q) ||
          v.address.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (filterCategory !== 'All' && v.category !== filterCategory) return false;
      return true;
    });
  }, [vendors, search, filterCategory]);

  const selectedVendor = useMemo(
    () => vendors.find((v) => v.id === selectedVendorId) ?? null,
    [vendors, selectedVendorId]
  );

  // Selected vendor ledger (always computed chronologically on all vendor entries in range)
  const selectedLedger = useMemo(() => {
    if (!selectedVendor) return { rows: [], totalPurchase: 0, totalPaid: 0, balance: 0 };
    const vEntries = filteredEntries.filter((e) => e.vendor_id === selectedVendor.id);
    return computeVendorLedger(vEntries);
  }, [selectedVendor, filteredEntries]);

  // ── Handlers ────────────────────────────────────────────────────────────────
  const openAddVendor = () => {
    setVendorForm({ ...EMPTY_VENDOR_FORM });
    setShowVendorModal(true);
  };

  const openEditVendor = (v: BbqVendor) => {
    setVendorForm({
      id: v.id,
      name: v.name,
      phone: v.phone,
      address: v.address,
      category: v.category,
      notes: v.notes || '',
    });
    setShowVendorModal(true);
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorForm.name.trim()) {
      notify('Please enter Vendor / Party name.');
      return;
    }
    setSavingVendor(true);
    try {
      await saveBbqVendor(email, {
        id: vendorForm.id,
        name: vendorForm.name,
        phone: vendorForm.phone,
        address: vendorForm.address,
        category: vendorForm.category,
        notes: vendorForm.notes,
      });
      setShowVendorModal(false);
      await reloadAll();
      notify(vendorForm.id ? 'Vendor updated!' : 'New Vendor added!');
    } finally {
      setSavingVendor(false);
    }
  };

  const handleDeleteVendor = async (v: BbqVendor) => {
    if (
      !window.confirm(
        `Delete vendor "${v.name}" and ALL of its purchase/payment ledger entries?`
      )
    ) {
      return;
    }
    await deleteBbqVendor(email, v.id);
    if (selectedVendorId === v.id) setSelectedVendorId(null);
    await reloadAll();
    notify('Vendor deleted.');
  };

  const openNewEntry = (vendorId: string, type: VendorLedgerEntryType) => {
    setEntryForm({
      vendor_id: vendorId,
      entry_type: type,
      entry_date: todayIso(),
      item_name: '',
      quantity: '',
      rate: '',
      amount: '',
      invoice_no: '',
      payment_method: 'Cash',
      reference_no: '',
      notes: '',
    });
    setShowEntryModal(true);
  };

  const openEditEntry = (entry: BbqVendorLedgerEntry) => {
    setEntryForm({
      id: entry.id,
      vendor_id: entry.vendor_id,
      entry_type: entry.entry_type,
      entry_date: entry.entry_date,
      item_name: entry.item_name || '',
      quantity: entry.quantity ? String(entry.quantity) : '',
      rate: entry.rate ? String(entry.rate) : '',
      amount: String(entry.amount || ''),
      invoice_no: entry.invoice_no || '',
      payment_method: entry.payment_method || 'Cash',
      reference_no: entry.reference_no || '',
      notes: entry.notes || '',
    });
    setShowEntryModal(true);
  };

  const handleQtyOrRateChange = (field: 'quantity' | 'rate', val: string) => {
    if (!entryForm) return;
    const nextQty = field === 'quantity' ? val : entryForm.quantity;
    const nextRate = field === 'rate' ? val : entryForm.rate;
    const q = Number(nextQty) || 0;
    const r = Number(nextRate) || 0;
    const autoAmt = q > 0 && r > 0 ? String(Number((q * r).toFixed(2))) : entryForm.amount;
    setEntryForm({ ...entryForm, [field]: val, amount: autoAmt });
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryForm) return;
    const amt = Number(entryForm.amount) || 0;
    if (amt <= 0) {
      notify('Please enter a valid Amount greater than 0.');
      return;
    }
    setSavingEntry(true);
    try {
      await saveBbqVendorLedgerEntry(email, {
        id: entryForm.id,
        vendor_id: entryForm.vendor_id,
        entry_type: entryForm.entry_type,
        entry_date: entryForm.entry_date,
        item_name: entryForm.item_name,
        quantity: Number(entryForm.quantity) || 0,
        rate: Number(entryForm.rate) || 0,
        amount: amt,
        invoice_no: entryForm.invoice_no,
        payment_method: entryForm.payment_method,
        reference_no: entryForm.reference_no,
        notes: entryForm.notes,
      });
      setShowEntryModal(false);
      setEntryForm(null);
      await reloadAll();
      notify(
        entryForm.entry_type === 'purchase'
          ? entryForm.id
            ? 'Purchase entry updated! Balance recalculated.'
            : 'Saman / Purchase added! Balance updated.'
          : entryForm.id
          ? 'Payment entry updated! Balance recalculated.'
          : 'Payment recorded! Remaining balance updated.'
      );
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteEntry = async (entry: BbqVendorLedgerEntry) => {
    const label = entry.entry_type === 'purchase' ? 'purchase entry' : 'payment entry';
    if (!window.confirm(`Delete this ${label} (${fmtRs(entry.amount)})? Balance will auto-update.`)) {
      return;
    }
    await deleteBbqVendorLedgerEntry(email, entry.id);
    await reloadAll();
    notify('Entry deleted. Balance updated.');
  };

  const activeVendorForEntry = entryForm
    ? vendors.find((v) => v.id === entryForm.vendor_id)
    : null;

  return (
    <div className="min-h-screen bg-slate-100 p-3 sm:p-6">
      <div className="mx-auto max-w-7xl space-y-4">
        {/* Toast Notification */}
        {toast && (
          <div className="fixed bottom-4 right-4 z-[60] flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-xl">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <span>{toast}</span>
          </div>
        )}

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => (selectedVendor ? setSelectedVendorId(null) : navigate(-1))}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="Back"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#c00000] flex items-center gap-2">
                <Wallet className="h-5 w-5" />
                <span>
                  {selectedVendor
                    ? `${selectedVendor.name} — Party Ledger (Khata)`
                    : 'Vendor Payments Ledger — BABU RAJPUT BAR BQ CENTER'}
                </span>
              </h1>
              <p className="text-xs text-slate-500">
                {selectedVendor
                  ? `${selectedVendor.category} • ${selectedVendor.phone || 'No phone'} • ${selectedVendor.address || 'No address'}`
                  : 'Manage separate party ledgers (Khata), saman purchases, payments, and remaining baqaya'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedVendor ? (
              <>
                <button
                  type="button"
                  onClick={() => openNewEntry(selectedVendor.id, 'purchase')}
                  className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-extrabold text-white shadow hover:bg-rose-700 cursor-pointer"
                >
                  <ArrowDownCircle className="h-4 w-4" />
                  <span>+ Saman Purchase</span>
                </button>
                <button
                  type="button"
                  onClick={() => openNewEntry(selectedVendor.id, 'payment')}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white shadow hover:bg-emerald-700 cursor-pointer"
                >
                  <ArrowUpCircle className="h-4 w-4" />
                  <span>+ Add Payment</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    printVendorLedgerPdf(
                      selectedVendor,
                      selectedLedger.rows,
                      selectedLedger,
                      dateRange.label
                    )
                  }
                  className="flex items-center gap-1.5 rounded-lg bg-[#c00000] px-3.5 py-2 text-xs font-extrabold text-white shadow hover:bg-red-800 cursor-pointer"
                >
                  <Printer className="h-4 w-4" />
                  <span>Print / PDF</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={openAddVendor}
                className="flex items-center gap-1.5 rounded-lg bg-[#c00000] px-4 py-2 text-xs font-extrabold text-white shadow hover:bg-red-800 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Add New Vendor</span>
              </button>
            )}
          </div>
        </div>

        {/* Date Filter Bar (Applies to both Dashboard and Ledger View) */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-bold text-slate-600">Date Filter:</span>
            {(
              [
                { id: 'all', label: 'All Time' },
                { id: 'today', label: 'Today' },
                { id: 'week', label: 'This Week' },
                { id: 'month', label: 'This Month' },
                { id: 'custom', label: 'Custom Date' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDatePreset(opt.id)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  datePreset === opt.id
                    ? 'border-[#c00000] bg-[#c00000] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {datePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1 font-semibold"
              />
              <span className="text-slate-500">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1 font-semibold"
              />
            </div>
          )}
        </div>

        {/* ── VIEW A: PER-VENDOR LEDGER (KHATA) ── */}
        {selectedVendor ? (
          <div className="space-y-4">
            {/* Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-rose-200 bg-white p-4 shadow-sm">
                <div className="text-[11px] font-bold uppercase text-rose-600">
                  Total Purchase (Saman / Debit)
                </div>
                <div className="mt-1 text-2xl font-black text-rose-700">
                  {fmtRs(selectedLedger.totalPurchase)}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
                <div className="text-[11px] font-bold uppercase text-emerald-600">
                  Total Payment Done (Credit)
                </div>
                <div className="mt-1 text-2xl font-black text-emerald-700">
                  {fmtRs(selectedLedger.totalPaid)}
                </div>
              </div>
              <div className="rounded-xl border-2 border-[#c00000] bg-red-50 p-4 shadow-sm">
                <div className="text-[11px] font-bold uppercase text-[#c00000]">
                  Remaining Balance (Baqaya)
                </div>
                <div className="mt-1 text-2xl font-black text-[#c00000]">
                  {fmtRs(selectedLedger.balance)}
                </div>
              </div>
            </div>

            {/* Ledger Table */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 px-4 py-3">
                <span className="text-sm font-extrabold text-slate-800">
                  Date-wise Ledger — {dateRange.label}
                </span>
                <span className="text-xs font-semibold text-slate-500">
                  {selectedLedger.rows.length} entries
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-[11px] uppercase text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-bold">Date</th>
                      <th className="px-4 py-3 font-bold">Description</th>
                      <th className="px-4 py-3 font-bold text-right text-rose-700">
                        Saman / Purchase (Debit)
                      </th>
                      <th className="px-4 py-3 font-bold text-right text-emerald-700">
                        Payment Paid (Credit)
                      </th>
                      <th className="px-4 py-3 font-bold text-right text-slate-900">
                        Remaining Balance
                      </th>
                      <th className="px-4 py-3 font-bold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedLedger.rows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-500">
                          No entries yet for <strong>{selectedVendor.name}</strong>. Click{' '}
                          <strong>+ Saman Purchase</strong> or <strong>+ Add Payment</strong> to start this ledger.
                        </td>
                      </tr>
                    ) : (
                      selectedLedger.rows.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-semibold whitespace-nowrap text-slate-700">
                            {r.entry_date}
                          </td>
                          <td className="px-4 py-3">
                            {r.entry_type === 'purchase' ? (
                              <div>
                                <span className="mr-1.5 inline-block rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                  SAMAN
                                </span>
                                <span className="font-bold text-slate-900">
                                  {r.item_name || 'Purchase'}
                                </span>
                                {r.quantity > 0 && (
                                  <span className="ml-1 text-[11px] text-slate-500">
                                    ({r.quantity} × {fmtRs(r.rate)})
                                  </span>
                                )}
                                {r.invoice_no && (
                                  <span className="ml-2 text-[11px] font-semibold text-slate-600">
                                    Bill #{r.invoice_no}
                                  </span>
                                )}
                                {r.notes && (
                                  <div className="mt-0.5 text-[11px] text-slate-500">{r.notes}</div>
                                )}
                              </div>
                            ) : (
                              <div>
                                <span className="mr-1.5 inline-block rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                  PAID
                                </span>
                                <span className="font-bold text-slate-900">
                                  {r.payment_method || 'Cash'}
                                </span>
                                {r.reference_no && (
                                  <span className="ml-2 text-[11px] font-semibold text-slate-600">
                                    Ref: {r.reference_no}
                                  </span>
                                )}
                                {r.notes && (
                                  <div className="mt-0.5 text-[11px] text-slate-500">{r.notes}</div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-extrabold text-rose-700 whitespace-nowrap">
                            {r.purchase_amount > 0 ? fmtRs(r.purchase_amount) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-extrabold text-emerald-700 whitespace-nowrap">
                            {r.payment_amount > 0 ? fmtRs(r.payment_amount) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-black text-slate-900 whitespace-nowrap">
                            {fmtRs(r.running_balance)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditEntry(r)}
                                className="rounded-md border border-blue-200 p-1.5 text-blue-600 hover:bg-blue-50 cursor-pointer"
                                title="Edit Entry"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteEntry(r)}
                                className="rounded-md border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Delete Entry"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          /* ── VIEW B: OVERALL PAYMENTS DASHBOARD ── */
          <div className="space-y-4">
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-[11px] font-bold uppercase text-slate-500">Total Vendors</div>
                <div className="mt-1 text-2xl font-black text-slate-900">{vendors.length}</div>
              </div>
              <div className="rounded-xl border border-rose-200 bg-white p-4 shadow-sm">
                <div className="text-[11px] font-bold uppercase text-rose-600">
                  Total Purchase (Saman)
                </div>
                <div className="mt-1 text-2xl font-black text-rose-700">
                  {fmtRs(overallTotals.totalPurchase)}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
                <div className="text-[11px] font-bold uppercase text-emerald-600">
                  Total Paid
                </div>
                <div className="mt-1 text-2xl font-black text-emerald-700">
                  {fmtRs(overallTotals.totalPaid)}
                </div>
              </div>
              <div className="rounded-xl border-2 border-[#c00000] bg-red-50 p-4 shadow-sm">
                <div className="text-[11px] font-bold uppercase text-[#c00000]">
                  Total Payable (Baqaya)
                </div>
                <div className="mt-1 text-2xl font-black text-[#c00000]">
                  {fmtRs(overallTotals.totalBalance)}
                </div>
              </div>
            </div>

            {/* Search & Category Filter */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center gap-2 border-b bg-slate-50 p-3">
                <div className="relative flex-1 min-w-[210px]">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search vendor by name, phone, category, or address..."
                    className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs font-medium outline-none focus:border-[#c00000]"
                  />
                </div>
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-[#c00000]"
                >
                  <option value="All">All Categories</option>
                  {VENDOR_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-[11px] uppercase text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-bold">Vendor / Party</th>
                      <th className="px-4 py-3 font-bold">Category</th>
                      <th className="px-4 py-3 font-bold text-right">Total Purchase</th>
                      <th className="px-4 py-3 font-bold text-right">Total Paid</th>
                      <th className="px-4 py-3 font-bold text-right">Remaining Baqaya</th>
                      <th className="px-4 py-3 font-bold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-500">
                          Loading vendor ledgers...
                        </td>
                      </tr>
                    ) : filteredVendors.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-500">
                          No vendors found. Click <strong>Add New Vendor</strong> to create your first party khata.
                        </td>
                      </tr>
                    ) : (
                      filteredVendors.map((v) => {
                        const st = vendorStatsMap.get(v.id) ?? {
                          totalPurchase: 0,
                          totalPaid: 0,
                          balance: 0,
                          count: 0,
                        };
                        return (
                          <tr
                            key={v.id}
                            className="hover:bg-red-50/40 transition cursor-pointer"
                            onClick={() => setSelectedVendorId(v.id)}
                          >
                            <td className="px-4 py-3">
                              <div className="font-extrabold text-slate-900 hover:text-[#c00000]">
                                {v.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 mt-0.5">
                                {v.phone && (
                                  <span className="flex items-center gap-1">
                                    <Phone className="h-3 w-3" /> {v.phone}
                                  </span>
                                )}
                                {v.address && (
                                  <span className="flex items-center gap-1">
                                    <MapPin className="h-3 w-3" /> {v.address}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                                {v.category}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-rose-700 whitespace-nowrap">
                              {fmtRs(st.totalPurchase)}
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-emerald-700 whitespace-nowrap">
                              {fmtRs(st.totalPaid)}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <span
                                className={`font-black ${
                                  st.balance > 0 ? 'text-[#c00000]' : 'text-emerald-700'
                                }`}
                              >
                                {fmtRs(st.balance)}
                              </span>
                            </td>
                            <td
                              className="px-4 py-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => setSelectedVendorId(v.id)}
                                  className="flex items-center gap-1 rounded-md border border-[#c00000] bg-white px-2 py-1 text-[10px] font-bold text-[#c00000] hover:bg-red-50 cursor-pointer"
                                  title="Open Ledger"
                                >
                                  <BookOpen className="h-3 w-3" />
                                  <span>Ledger</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openNewEntry(v.id, 'purchase')}
                                  className="rounded-md bg-rose-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                                  title="Add Purchase / Saman"
                                >
                                  + Saman
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openNewEntry(v.id, 'payment')}
                                  className="rounded-md bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                                  title="Add Payment"
                                >
                                  + Pay
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditVendor(v)}
                                  className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                  title="Edit Vendor"
                                >
                                  <Edit2 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteVendor(v)}
                                  className="rounded-md border border-rose-200 p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="Delete Vendor"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── MODAL: ADD / EDIT VENDOR ── */}
      {showVendorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3">
          <form
            onSubmit={(e) => void handleSaveVendor(e)}
            className="w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#c00000] px-5 py-3 text-white">
              <h2 className="text-sm font-extrabold">
                {vendorForm.id ? 'Edit Vendor / Party' : 'Add New Vendor / Party'}
              </h2>
              <button
                type="button"
                onClick={() => setShowVendorModal(false)}
                className="cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="mb-1 block font-bold text-slate-700">
                  Vendor / Party Name *
                </label>
                <input
                  required
                  type="text"
                  value={vendorForm.name}
                  onChange={(e) => setVendorForm({ ...vendorForm, name: e.target.value })}
                  placeholder="e.g. Madina Chicken Suppliers"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Phone / WhatsApp</label>
                <input
                  type="text"
                  value={vendorForm.phone}
                  onChange={(e) => setVendorForm({ ...vendorForm, phone: e.target.value })}
                  placeholder="0300-1234567"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Category</label>
                <select
                  value={vendorForm.category}
                  onChange={(e) => setVendorForm({ ...vendorForm, category: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:border-[#c00000]"
                >
                  {VENDOR_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block font-bold text-slate-700">Address</label>
                <input
                  type="text"
                  value={vendorForm.address}
                  onChange={(e) => setVendorForm({ ...vendorForm, address: e.target.value })}
                  placeholder="Market / Shop / City"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block font-bold text-slate-700">Notes</label>
                <input
                  type="text"
                  value={vendorForm.notes}
                  onChange={(e) => setVendorForm({ ...vendorForm, notes: e.target.value })}
                  placeholder="Optional notes"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setShowVendorModal(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingVendor}
                className="rounded-lg bg-[#c00000] px-5 py-2 text-xs font-extrabold text-white hover:bg-red-800 cursor-pointer"
              >
                {savingVendor ? 'Saving...' : vendorForm.id ? 'Update Vendor' : 'Save Vendor'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL: ADD / EDIT PURCHASE (DEBIT) OR PAYMENT (CREDIT) ── */}
      {showEntryModal && entryForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3">
          <form
            onSubmit={(e) => void handleSaveEntry(e)}
            className="w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-2xl"
          >
            <div
              className={`flex items-center justify-between px-5 py-3 text-white ${
                entryForm.entry_type === 'purchase' ? 'bg-rose-600' : 'bg-emerald-600'
              }`}
            >
              <h2 className="text-sm font-extrabold">
                {entryForm.id ? 'Edit ' : 'Add '}
                {entryForm.entry_type === 'purchase'
                  ? `Saman / Purchase (Debit) — ${activeVendorForEntry?.name || ''}`
                  : `Payment (Credit) — ${activeVendorForEntry?.name || ''}`}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowEntryModal(false);
                  setEntryForm(null);
                }}
                className="cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">Date *</label>
                <input
                  required
                  type="date"
                  value={entryForm.entry_date}
                  onChange={(e) => setEntryForm({ ...entryForm, entry_date: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                />
              </div>

              {entryForm.entry_type === 'purchase' ? (
                <>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Bill / Invoice No
                    </label>
                    <input
                      type="text"
                      value={entryForm.invoice_no}
                      onChange={(e) => setEntryForm({ ...entryForm, invoice_no: e.target.value })}
                      placeholder="e.g. INV-102"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-bold text-slate-700">
                      Item / Saman Name *
                    </label>
                    <input
                      required
                      type="text"
                      value={entryForm.item_name}
                      onChange={(e) => setEntryForm({ ...entryForm, item_name: e.target.value })}
                      placeholder="e.g. Chicken Breast / Beef / Masala / Oil"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Quantity (KG / Pcs)</label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={entryForm.quantity}
                      onChange={(e) => handleQtyOrRateChange('quantity', e.target.value)}
                      placeholder="e.g. 20"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Rate (Rs)</label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={entryForm.rate}
                      onChange={(e) => handleQtyOrRateChange('rate', e.target.value)}
                      placeholder="e.g. 650"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-bold text-rose-700">
                      Total Amount (Rs) * — Adds to Payable Balance
                    </label>
                    <input
                      required
                      type="number"
                      min={0.01}
                      step="any"
                      value={entryForm.amount}
                      onChange={(e) => setEntryForm({ ...entryForm, amount: e.target.value })}
                      placeholder="Auto-calculated or enter total"
                      className="w-full rounded-lg border-2 border-rose-300 bg-rose-50 px-3 py-2 text-sm font-black text-rose-800 outline-none focus:border-rose-600"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Payment Method</label>
                    <select
                      value={entryForm.payment_method}
                      onChange={(e) =>
                        setEntryForm({ ...entryForm, payment_method: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:border-emerald-600"
                    >
                      {VENDOR_PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block font-bold text-emerald-700">
                      Amount Paid (Rs) * — Minus from Balance
                    </label>
                    <input
                      required
                      type="number"
                      min={0.01}
                      step="any"
                      value={entryForm.amount}
                      onChange={(e) => setEntryForm({ ...entryForm, amount: e.target.value })}
                      placeholder="e.g. 10000"
                      className="w-full rounded-lg border-2 border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-black text-emerald-800 outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Reference No</label>
                    <input
                      type="text"
                      value={entryForm.reference_no}
                      onChange={(e) =>
                        setEntryForm({ ...entryForm, reference_no: e.target.value })
                      }
                      placeholder="TID / Cheque / Slip #"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-emerald-600"
                    />
                  </div>
                </>
              )}

              <div className="sm:col-span-2">
                <label className="mb-1 block font-bold text-slate-700">Notes</label>
                <input
                  type="text"
                  value={entryForm.notes}
                  onChange={(e) => setEntryForm({ ...entryForm, notes: e.target.value })}
                  placeholder="Optional details / remarks"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => {
                  setShowEntryModal(false);
                  setEntryForm(null);
                }}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEntry}
                className={`rounded-lg px-5 py-2 text-xs font-extrabold text-white cursor-pointer ${
                  entryForm.entry_type === 'purchase'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {savingEntry
                  ? 'Saving...'
                  : entryForm.id
                  ? 'Update Entry'
                  : entryForm.entry_type === 'purchase'
                  ? 'Save Purchase'
                  : 'Save Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default BarbecueCenterPayments;
