/**
 * BusinessVendorLedger — Account Ledger Statement System
 *
 * STRICTLY ISOLATED for Business Model > Payments section ONLY.
 * Zero changes to other models (Pharmacy, BBQ Center), other modules, or global DB.
 *
 * Exact Account Ledger Statement layout:
 *   Header: Business Name, Address, Title: Account Ledger Statement
 *   Row:    Account: [Company Name] | Criteria: From [Date] To [Date]
 *   Cols:   Date | Document | Description | Debit | Credit | Balance
 *   First:  Opening Balance ---->>>
 *   Last:   Totals | Total Debit | Total Credit | Remaining Balance
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Building2,
  CheckCircle2,
  Edit2,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent } from '@genx/ui/Card';
import { Button } from '@genx/ui/Button';
import {
  buildAccountLedgerStatement,
  deleteBizLedgerEntry,
  deleteBizVendor,
  loadBizLedgerEntries,
  loadBizLedgerHeader,
  loadBizVendors,
  saveBizLedgerEntry,
  saveBizLedgerHeader,
  saveBizVendor,
  type AccountLedgerStatement,
  type BizLedgerEntry,
  type BizLedgerHeaderConfig,
  type BizVendor,
} from './vendorLedgerStore';

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function fmtNum(val: number): string {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return '0';
  return n % 1 === 0
    ? n.toLocaleString('en-PK', { maximumFractionDigits: 0 })
    : n.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function printAccountLedgerStatement(
  header: BizLedgerHeaderConfig,
  vendor: BizVendor,
  statement: AccountLedgerStatement,
  fromDate: string,
  toDate: string
) {
  const criteriaText = `From ${fromDate || 'Start'} To ${toDate || 'Present'}`;

  const txRowsHtml = statement.rows
    .map(
      (r) => `
      <tr>
        <td>${escapeHtml(r.date)}</td>
        <td>${escapeHtml(r.document || '')}</td>
        <td>${escapeHtml(r.description || '')}</td>
        <td class="num">${r.debit > 0 ? fmtNum(r.debit) : ''}</td>
        <td class="num">${r.credit > 0 ? fmtNum(r.credit) : ''}</td>
        <td class="num bold">${fmtNum(r.balance)}</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Account Ledger Statement - ${escapeHtml(vendor.name)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 0; background: #fff; }
    .sheet { width: 100%; max-width: 190mm; margin: 0 auto; }
    .hdr { text-align: center; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 10px; }
    .biz-name { font-size: 22px; font-weight: 800; margin: 0; letter-spacing: 0.3px; }
    .biz-addr { font-size: 12px; color: #444; margin: 3px 0 6px; }
    .title { font-size: 15px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; margin: 0; }
    .meta-row { display: flex; justify-content: space-between; align-items: center; border: 1px solid #222; background: #f3f4f6; padding: 6px 10px; font-size: 12px; margin-bottom: 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    th { border: 1px solid #222; background: #e5e7eb; padding: 6px 7px; text-align: left; font-weight: 800; }
    th.num, td.num { text-align: right; white-space: nowrap; }
    td { border: 1px solid #444; padding: 5px 7px; vertical-align: top; }
    .bold { font-weight: 700; }
    .opening-row td { background: #f9fafb; font-weight: 700; }
    .totals-row td { background: #e5e7eb; font-weight: 800; border-top: 2px solid #111; font-size: 12px; }
    .printed { margin-top: 12px; display: flex; justify-content: space-between; font-size: 10.5px; color: #555; }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="hdr">
      <div class="biz-name">${escapeHtml(header.businessName)}</div>
      ${header.businessAddress ? `<div class="biz-addr">${escapeHtml(header.businessAddress)}</div>` : ''}
      <div class="title">Account Ledger Statement</div>
    </div>

    <div class="meta-row">
      <div><strong>Account:</strong> ${escapeHtml(vendor.name)}${vendor.phone ? ` (${escapeHtml(vendor.phone)})` : ''}</div>
      <div><strong>Criteria:</strong> ${escapeHtml(criteriaText)}</div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:13%;">Date</th>
          <th style="width:14%;">Document</th>
          <th style="width:31%;">Description</th>
          <th class="num" style="width:14%;">Debit</th>
          <th class="num" style="width:14%;">Credit</th>
          <th class="num" style="width:14%;">Balance</th>
        </tr>
      </thead>
      <tbody>
        <tr class="opening-row">
          <td>${escapeHtml(fromDate || '')}</td>
          <td></td>
          <td>Opening Balance ----&gt;&gt;&gt;</td>
          <td class="num"></td>
          <td class="num"></td>
          <td class="num">${fmtNum(statement.openingBalance)}</td>
        </tr>
        ${txRowsHtml}
        <tr class="totals-row">
          <td colspan="3" style="text-align:right;">Totals</td>
          <td class="num">${fmtNum(statement.totalDebit)}</td>
          <td class="num">${fmtNum(statement.totalCredit)}</td>
          <td class="num">${fmtNum(statement.closingBalance)}</td>
        </tr>
      </tbody>
    </table>

    <div class="printed">
      <span>Printed: ${escapeHtml(todayIso())}</span>
      <span>Authorized Signature: _____________________</span>
    </div>
  </div>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=900,height=960');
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
  openingBalance: string;
}

interface EntryFormState {
  id?: string;
  vendorId: string;
  mode: 'debit' | 'credit';
  date: string;
  document: string;
  description: string;
  amount: string;
}

export function BusinessVendorLedger() {
  const { user } = useAuth();
  const userScope = user?.id || user?.email || 'business_default';

  const [header, setHeader] = useState<BizLedgerHeaderConfig>(() =>
    loadBizLedgerHeader(userScope, user?.name || 'Business Name')
  );
  const [vendors, setVendors] = useState<BizVendor[]>(() => loadBizVendors(userScope));
  const [entries, setEntries] = useState<BizLedgerEntry[]>(() => loadBizLedgerEntries(userScope));
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  // Modals
  const [showHeaderModal, setShowHeaderModal] = useState(false);
  const [headerDraft, setHeaderDraft] = useState<BizLedgerHeaderConfig>(header);

  const [showVendorModal, setShowVendorModal] = useState(false);
  const [vendorForm, setVendorForm] = useState<VendorFormState>({
    name: '',
    phone: '',
    address: '',
    openingBalance: '0',
  });

  const [entryForm, setEntryForm] = useState<EntryFormState | null>(null);

  useEffect(() => {
    const h = loadBizLedgerHeader(userScope, user?.name || 'Business Name');
    setHeader(h);
    setHeaderDraft(h);
    setVendors(loadBizVendors(userScope));
    setEntries(loadBizLedgerEntries(userScope));
  }, [userScope, user?.name]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  };

  // Vendor list stats (full running balance + totals in selected date range)
  const vendorSummaryMap = useMemo(() => {
    const map = new Map<string, AccountLedgerStatement>();
    for (const v of vendors) {
      map.set(v.id, buildAccountLedgerStatement(v, entries, fromDate, toDate));
    }
    return map;
  }, [vendors, entries, fromDate, toDate]);

  const overallTotals = useMemo(() => {
    let totalDebit = 0;
    let totalCredit = 0;
    let totalBalance = 0;
    for (const st of vendorSummaryMap.values()) {
      totalDebit += st.totalDebit;
      totalCredit += st.totalCredit;
      totalBalance += st.closingBalance;
    }
    return { totalDebit, totalCredit, totalBalance };
  }, [vendorSummaryMap]);

  const filteredVendors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vendors.filter((v) => {
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.phone.toLowerCase().includes(q) ||
        v.address.toLowerCase().includes(q)
      );
    });
  }, [vendors, search]);

  const selectedVendor = useMemo(
    () => vendors.find((v) => v.id === selectedVendorId) ?? null,
    [vendors, selectedVendorId]
  );

  const selectedStatement = useMemo(() => {
    if (!selectedVendor) return null;
    return buildAccountLedgerStatement(selectedVendor, entries, fromDate, toDate);
  }, [selectedVendor, entries, fromDate, toDate]);

  // ── Handlers ────────────────────────────────────────────────────────────────
  const handleSaveHeader = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveBizLedgerHeader(userScope, headerDraft);
    setHeader(saved);
    setShowHeaderModal(false);
    notify('Statement header updated.');
  };

  const openAddVendor = () => {
    setVendorForm({ name: '', phone: '', address: '', openingBalance: '0' });
    setShowVendorModal(true);
  };

  const openEditVendor = (v: BizVendor) => {
    setVendorForm({
      id: v.id,
      name: v.name,
      phone: v.phone,
      address: v.address,
      openingBalance: String(v.openingBalance || 0),
    });
    setShowVendorModal(true);
  };

  const handleSaveVendor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorForm.name.trim()) return;
    const next = saveBizVendor(userScope, {
      id: vendorForm.id,
      name: vendorForm.name,
      phone: vendorForm.phone,
      address: vendorForm.address,
      openingBalance: Number(vendorForm.openingBalance) || 0,
    });
    setVendors(next);
    setShowVendorModal(false);
    notify(vendorForm.id ? 'Company updated! Balance recalculated.' : 'Company / Vendor added!');
  };

  const handleDeleteVendor = (v: BizVendor) => {
    if (!window.confirm(`Delete "${v.name}" and all its ledger entries?`)) return;
    const res = deleteBizVendor(userScope, v.id);
    setVendors(res.vendors);
    setEntries(res.entries);
    if (selectedVendorId === v.id) setSelectedVendorId(null);
    notify('Company deleted.');
  };

  const openNewEntry = (vendorId: string, mode: 'debit' | 'credit') => {
    setEntryForm({
      vendorId,
      mode,
      date: todayIso(),
      document: '',
      description: mode === 'credit' ? 'Cash Paid' : '',
      amount: '',
    });
  };

  const openEditEntry = (entry: BizLedgerEntry) => {
    setEntryForm({
      id: entry.id,
      vendorId: entry.vendorId,
      mode: entry.debit > 0 ? 'debit' : 'credit',
      date: entry.date,
      document: entry.document,
      description: entry.description,
      amount: String(entry.debit > 0 ? entry.debit : entry.credit),
    });
  };

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryForm) return;
    const amt = Number(entryForm.amount) || 0;
    if (amt <= 0) {
      notify('Please enter an amount greater than 0.');
      return;
    }
    const next = saveBizLedgerEntry(userScope, {
      id: entryForm.id,
      vendorId: entryForm.vendorId,
      date: entryForm.date,
      document: entryForm.document,
      description: entryForm.description,
      debit: entryForm.mode === 'debit' ? amt : 0,
      credit: entryForm.mode === 'credit' ? amt : 0,
    });
    setEntries(next);
    setEntryForm(null);
    notify(
      entryForm.id
        ? 'Entry updated! Running balance recalculated.'
        : entryForm.mode === 'debit'
        ? 'Debit entry added! Balance increased.'
        : 'Credit / Payment added! Balance reduced.'
    );
  };

  const handleDeleteEntry = (entry: BizLedgerEntry) => {
    if (!window.confirm('Delete this ledger entry? Running balance will auto-recalculate.')) {
      return;
    }
    const next = deleteBizLedgerEntry(userScope, entry.id);
    setEntries(next);
    notify('Entry deleted. Balance recalculated.');
  };

  const entryVendor = entryForm ? vendors.find((v) => v.id === entryForm.vendorId) : null;

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-[60] flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {selectedVendor && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelectedVendorId(null)}
            >
              <ArrowLeft className="h-4 w-4 mr-1" /> Back
            </Button>
          )}
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-text flex items-center gap-2">
              <Building2 className="h-6 w-6 text-primary" />
              <span>
                {selectedVendor ? `${selectedVendor.name}` : 'Vendor Payments Ledger'}
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-text-secondary mt-0.5">
              {selectedVendor
                ? 'Account Ledger Statement — Debit (Bills) / Credit (Payments) / Running Balance'
                : 'Separate party accounts (Account Ledger Statement) for Business Model'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setHeaderDraft(header);
              setShowHeaderModal(true);
            }}
          >
            <Settings2 className="h-4 w-4 mr-1.5" /> Statement Header
          </Button>
          {selectedVendor && selectedStatement ? (
            <>
              <Button
                size="sm"
                className="bg-rose-600 hover:bg-rose-700 text-white"
                onClick={() => openNewEntry(selectedVendor.id, 'debit')}
              >
                <Plus className="h-4 w-4 mr-1" /> Debit Entry
              </Button>
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={() => openNewEntry(selectedVendor.id, 'credit')}
              >
                <Plus className="h-4 w-4 mr-1" /> Credit / Payment
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  printAccountLedgerStatement(
                    header,
                    selectedVendor,
                    selectedStatement,
                    fromDate,
                    toDate
                  )
                }
              >
                <Printer className="h-4 w-4 mr-1.5" /> Print / PDF
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={openAddVendor}>
              <Plus className="h-4 w-4 mr-1.5" /> Add Company / Vendor
            </Button>
          )}
        </div>
      </div>

      {/* Date Filter Bar */}
      <Card>
        <CardContent className="p-3 flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-text">Criteria:</span>
          <label className="flex items-center gap-1.5 text-text-secondary">
            <span>From</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs text-text outline-none focus:border-primary"
            />
          </label>
          <label className="flex items-center gap-1.5 text-text-secondary">
            <span>To</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs text-text outline-none focus:border-primary"
            />
          </label>
          {(fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
              }}
              className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:text-text cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> All Dates
            </button>
          )}
        </CardContent>
      </Card>

      {/* ── ACCOUNT LEDGER STATEMENT VIEW (EXACT TEMPLATE) ── */}
      {selectedVendor && selectedStatement ? (
        <div className="rounded-xl border border-slate-300 bg-white text-slate-900 shadow-sm overflow-hidden">
          {/* Statement Header */}
          <div className="border-b-2 border-slate-900 px-5 py-4 text-center">
            <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              {header.businessName}
            </div>
            {header.businessAddress && (
              <div className="text-xs text-slate-600 mt-0.5">{header.businessAddress}</div>
            )}
            <div className="mt-2 text-sm font-extrabold uppercase tracking-widest text-slate-900">
              Account Ledger Statement
            </div>
          </div>

          {/* Account & Criteria Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-400 bg-slate-100 px-4 py-2.5 text-xs sm:text-sm">
            <div>
              <span className="font-bold">Account:</span>{' '}
              <span className="font-extrabold text-slate-900">{selectedVendor.name}</span>
              {selectedVendor.phone && (
                <span className="ml-2 text-xs text-slate-600">({selectedVendor.phone})</span>
              )}
              <button
                type="button"
                onClick={() => openEditVendor(selectedVendor)}
                className="ml-2 text-[11px] font-semibold text-blue-700 underline cursor-pointer"
              >
                Edit / Opening Bal
              </button>
            </div>
            <div>
              <span className="font-bold">Criteria:</span>{' '}
              <span>
                From <strong>{fromDate || 'Start'}</strong> To{' '}
                <strong>{toDate || 'Present'}</strong>
              </span>
            </div>
          </div>

          {/* Statement Table */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-200 text-slate-900">
                  <th className="border border-slate-400 px-3 py-2 text-left font-bold whitespace-nowrap">
                    Date
                  </th>
                  <th className="border border-slate-400 px-3 py-2 text-left font-bold whitespace-nowrap">
                    Document
                  </th>
                  <th className="border border-slate-400 px-3 py-2 text-left font-bold">
                    Description
                  </th>
                  <th className="border border-slate-400 px-3 py-2 text-right font-bold whitespace-nowrap">
                    Debit
                  </th>
                  <th className="border border-slate-400 px-3 py-2 text-right font-bold whitespace-nowrap">
                    Credit
                  </th>
                  <th className="border border-slate-400 px-3 py-2 text-right font-bold whitespace-nowrap">
                    Balance
                  </th>
                  <th className="border border-slate-400 px-2 py-2 text-center font-bold w-20">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {/* FIRST ROW: Opening Balance */}
                <tr className="bg-slate-50 font-bold text-slate-900">
                  <td className="border border-slate-300 px-3 py-2 whitespace-nowrap">
                    {fromDate || ''}
                  </td>
                  <td className="border border-slate-300 px-3 py-2"></td>
                  <td className="border border-slate-300 px-3 py-2">
                    Opening Balance ----&gt;&gt;&gt;
                  </td>
                  <td className="border border-slate-300 px-3 py-2 text-right"></td>
                  <td className="border border-slate-300 px-3 py-2 text-right"></td>
                  <td className="border border-slate-300 px-3 py-2 text-right whitespace-nowrap">
                    {fmtNum(selectedStatement.openingBalance)}
                  </td>
                  <td className="border border-slate-300 px-2 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => openEditVendor(selectedVendor)}
                      className="rounded p-1 text-blue-700 hover:bg-blue-50 cursor-pointer"
                      title="Edit Opening Balance"
                    >
                      <Edit2 className="h-3.5 w-3.5 inline" />
                    </button>
                  </td>
                </tr>

                {/* TRANSACTION ROWS */}
                {selectedStatement.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="border border-slate-300 px-4 py-8 text-center text-xs text-slate-500"
                    >
                      No transactions in this date range. Click <strong>Debit Entry</strong> (bill/saman) or{' '}
                      <strong>Credit / Payment</strong> to add entries.
                    </td>
                  </tr>
                ) : (
                  selectedStatement.rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="border border-slate-300 px-3 py-2 whitespace-nowrap">
                        {r.date}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 whitespace-nowrap">
                        {r.document || ''}
                      </td>
                      <td className="border border-slate-300 px-3 py-2">{r.description || ''}</td>
                      <td className="border border-slate-300 px-3 py-2 text-right font-semibold text-rose-700 whitespace-nowrap">
                        {r.debit > 0 ? fmtNum(r.debit) : ''}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-right font-semibold text-emerald-700 whitespace-nowrap">
                        {r.credit > 0 ? fmtNum(r.credit) : ''}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-right font-bold text-slate-900 whitespace-nowrap">
                        {fmtNum(r.balance)}
                      </td>
                      <td className="border border-slate-300 px-2 py-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditEntry(r)}
                          className="mr-1 rounded p-1 text-blue-700 hover:bg-blue-50 cursor-pointer"
                          title="Edit Entry"
                        >
                          <Edit2 className="h-3.5 w-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteEntry(r)}
                          className="rounded p-1 text-rose-700 hover:bg-rose-50 cursor-pointer"
                          title="Delete Entry"
                        >
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}

                {/* LAST ROW: Totals */}
                <tr className="bg-slate-200 font-extrabold text-slate-900 border-t-2 border-slate-900">
                  <td
                    colSpan={3}
                    className="border border-slate-400 px-3 py-2.5 text-right uppercase tracking-wide"
                  >
                    Totals
                  </td>
                  <td className="border border-slate-400 px-3 py-2.5 text-right text-rose-800 whitespace-nowrap">
                    {fmtNum(selectedStatement.totalDebit)}
                  </td>
                  <td className="border border-slate-400 px-3 py-2.5 text-right text-emerald-800 whitespace-nowrap">
                    {fmtNum(selectedStatement.totalCredit)}
                  </td>
                  <td className="border border-slate-400 px-3 py-2.5 text-right text-slate-950 whitespace-nowrap">
                    {fmtNum(selectedStatement.closingBalance)}
                  </td>
                  <td className="border border-slate-400 px-2 py-2.5"></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ── COMPANY / VENDOR LIST VIEW ── */
        <div className="space-y-4">
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-text-muted font-medium">Total Companies</div>
                <div className="text-2xl font-bold text-text mt-1">{vendors.length}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-text-muted font-medium">Total Debit (Bills)</div>
                <div className="text-2xl font-bold text-rose-500 mt-1">
                  {fmtNum(overallTotals.totalDebit)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-text-muted font-medium">Total Credit (Paid)</div>
                <div className="text-2xl font-bold text-emerald-500 mt-1">
                  {fmtNum(overallTotals.totalCredit)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-text-muted font-medium">Remaining Payable</div>
                <div className="text-2xl font-bold text-primary mt-1">
                  {fmtNum(overallTotals.totalBalance)}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Company / Vendor by name, phone, or address..."
              className="w-full rounded-lg border border-border bg-bg pl-9 pr-4 py-2 text-sm text-text outline-none focus:border-primary"
            />
          </div>

          {/* Company Table */}
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-border text-text-muted uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Company / Vendor</th>
                    <th className="px-4 py-3 font-semibold text-right">Opening Bal</th>
                    <th className="px-4 py-3 font-semibold text-right">Total Debit</th>
                    <th className="px-4 py-3 font-semibold text-right">Total Credit</th>
                    <th className="px-4 py-3 font-semibold text-right">Balance</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredVendors.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-text-muted">
                        No companies added yet. Click <strong>Add Company / Vendor</strong> to create your first Account Ledger.
                      </td>
                    </tr>
                  ) : (
                    filteredVendors.map((v) => {
                      const st = vendorSummaryMap.get(v.id);
                      return (
                        <tr
                          key={v.id}
                          className="hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer transition"
                          onClick={() => setSelectedVendorId(v.id)}
                        >
                          <td className="px-4 py-3">
                            <div className="font-bold text-text">{v.name}</div>
                            <div className="text-[11px] text-text-secondary">
                              {v.phone || 'No phone'}
                              {v.address ? ` • ${v.address}` : ''}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right text-text-secondary whitespace-nowrap">
                            {fmtNum(st?.openingBalance ?? v.openingBalance)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-rose-500 whitespace-nowrap">
                            {fmtNum(st?.totalDebit ?? 0)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-emerald-500 whitespace-nowrap">
                            {fmtNum(st?.totalCredit ?? 0)}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-text whitespace-nowrap">
                            {fmtNum(st?.closingBalance ?? v.openingBalance)}
                          </td>
                          <td
                            className="px-4 py-3 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setSelectedVendorId(v.id)}
                                className="inline-flex items-center gap-1 rounded border border-primary/50 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10 cursor-pointer"
                              >
                                <BookOpen className="h-3 w-3" /> Ledger
                              </button>
                              <button
                                type="button"
                                onClick={() => openNewEntry(v.id, 'debit')}
                                className="rounded bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
                              >
                                + Dr
                              </button>
                              <button
                                type="button"
                                onClick={() => openNewEntry(v.id, 'credit')}
                                className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                              >
                                + Cr
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditVendor(v)}
                                className="rounded border border-border p-1 text-text-secondary hover:text-text cursor-pointer"
                                title="Edit Company"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteVendor(v)}
                                className="rounded border border-rose-500/30 p-1 text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                title="Delete Company"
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
          </Card>
        </div>
      )}

      {/* ── MODAL: EDIT STATEMENT HEADER ── */}
      {showHeaderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3">
          <form
            onSubmit={handleSaveHeader}
            className="w-full max-w-md overflow-hidden rounded-xl border border-border bg-white text-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between bg-slate-900 px-5 py-3 text-white">
              <h2 className="text-sm font-bold">Statement Header Settings</h2>
              <button type="button" onClick={() => setShowHeaderModal(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">Business Name *</label>
                <input
                  required
                  type="text"
                  value={headerDraft.businessName}
                  onChange={(e) => setHeaderDraft({ ...headerDraft, businessName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Address</label>
                <input
                  type="text"
                  value={headerDraft.businessAddress}
                  onChange={(e) =>
                    setHeaderDraft({ ...headerDraft, businessAddress: e.target.value })
                  }
                  placeholder="Shop / Market / City"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setShowHeaderModal(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-bold text-white cursor-pointer"
              >
                Save Header
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL: ADD / EDIT COMPANY / VENDOR ── */}
      {showVendorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3">
          <form
            onSubmit={handleSaveVendor}
            className="w-full max-w-md overflow-hidden rounded-xl bg-white text-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between bg-slate-900 px-5 py-3 text-white">
              <h2 className="text-sm font-bold">
                {vendorForm.id ? 'Edit Company / Vendor' : 'Add Company / Vendor'}
              </h2>
              <button type="button" onClick={() => setShowVendorModal(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">Company / Vendor Name *</label>
                <input
                  required
                  type="text"
                  value={vendorForm.name}
                  onChange={(e) => setVendorForm({ ...vendorForm, name: e.target.value })}
                  placeholder="e.g. Al-Madina Traders"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Phone</label>
                <input
                  type="text"
                  value={vendorForm.phone}
                  onChange={(e) => setVendorForm({ ...vendorForm, phone: e.target.value })}
                  placeholder="0300-1234567"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Address</label>
                <input
                  type="text"
                  value={vendorForm.address}
                  onChange={(e) => setVendorForm({ ...vendorForm, address: e.target.value })}
                  placeholder="Market / City"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Opening Balance</label>
                <input
                  type="number"
                  step="any"
                  value={vendorForm.openingBalance}
                  onChange={(e) =>
                    setVendorForm({ ...vendorForm, openingBalance: e.target.value })
                  }
                  placeholder="0"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setShowVendorModal(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-bold text-white cursor-pointer"
              >
                {vendorForm.id ? 'Update' : 'Save Company'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL: ADD / EDIT DEBIT OR CREDIT ENTRY ── */}
      {entryForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3">
          <form
            onSubmit={handleSaveEntry}
            className="w-full max-w-md overflow-hidden rounded-xl bg-white text-slate-900 shadow-2xl"
          >
            <div
              className={`flex items-center justify-between px-5 py-3 text-white ${
                entryForm.mode === 'debit' ? 'bg-rose-600' : 'bg-emerald-600'
              }`}
            >
              <h2 className="text-sm font-bold">
                {entryForm.id ? 'Edit ' : 'Add '}
                {entryForm.mode === 'debit' ? 'Debit Entry (Bill / Saman)' : 'Credit Entry (Payment Paid)'}
                {entryVendor ? ` — ${entryVendor.name}` : ''}
              </h2>
              <button type="button" onClick={() => setEntryForm(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Date *</label>
                  <input
                    required
                    type="date"
                    value={entryForm.date}
                    onChange={(e) => setEntryForm({ ...entryForm, date: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Document No</label>
                  <input
                    type="text"
                    value={entryForm.document}
                    onChange={(e) => setEntryForm({ ...entryForm, document: e.target.value })}
                    placeholder={entryForm.mode === 'debit' ? 'Bill / INV #' : 'PV / Slip #'}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Description *</label>
                <input
                  required
                  type="text"
                  value={entryForm.description}
                  onChange={(e) => setEntryForm({ ...entryForm, description: e.target.value })}
                  placeholder={
                    entryForm.mode === 'debit'
                      ? 'e.g. Purchase Bill / Saman details'
                      : 'e.g. Cash Paid / Online Paid / Bank Transfer'
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none"
                />
              </div>
              <div>
                <label
                  className={`mb-1 block font-bold ${
                    entryForm.mode === 'debit' ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {entryForm.mode === 'debit'
                    ? 'Debit Amount * (Adds to Balance)'
                    : 'Credit Amount * (Reduces Balance)'}
                </label>
                <input
                  required
                  type="number"
                  min={0.01}
                  step="any"
                  value={entryForm.amount}
                  onChange={(e) => setEntryForm({ ...entryForm, amount: e.target.value })}
                  placeholder="0"
                  className={`w-full rounded-lg border-2 px-3 py-2 text-sm font-bold outline-none ${
                    entryForm.mode === 'debit'
                      ? 'border-rose-300 bg-rose-50 text-rose-800'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  }`}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setEntryForm(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`rounded-lg px-5 py-2 text-xs font-bold text-white cursor-pointer ${
                  entryForm.mode === 'debit'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {entryForm.id ? 'Update Entry' : entryForm.mode === 'debit' ? 'Save Debit' : 'Save Credit'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default BusinessVendorLedger;
