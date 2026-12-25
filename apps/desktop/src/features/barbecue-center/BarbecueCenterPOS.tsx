/**
 * BarbecueCenterPOS — Dedicated POS for brbarbequecenter@gmail.com ONLY
 *
 * Activated ONLY when:
 *   user.email === 'brbarbequecenter@gmail.com' && custom_bill_enabled === 1
 *
 * Keeps existing GENX POS visual layout while implementing:
 * - Hardcoded 16 Urdu items ONLY (no English names on cards, RTL Nastaliq font)
 * - Top event/party booking form saved with the order
 * - Cart table: Sr No | Item Name (Urdu) | Weight (KG) | Rate (Rs/KG) | Amount
 * - Footer: Total Amount, Advance, Baqaya Jaat (Total - Advance)
 * - Separate barbecue_center_inventory deduction (non-blocking, Stock Low warning only)
 * - Exact Red A4 Bill printing (matching reference image)
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutGrid,
  Package,
  Printer,
  Receipt,
  Search,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  LogOut,
  Eye,
  RotateCcw,
  User as UserRound,
  Users,
  Wallet,
  X,
  BarChart3,
  Settings2,
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { posOrderRepo } from '@/lib/auto-care-db';
import {
  BARBECUE_CENTER_ITEMS,
  BARBECUE_CENTER_META,
  BARBECUE_LOW_STOCK_THRESHOLD_KG,
  URDU_FONT_FAMILY,
  serializeBarbecueOrderNotes,
  type BarbecueCenterItem,
  type BarbecueOrderEventDetails,
  type BarbecueOrderLineItem,
  type BarbecueOrderPayload,
} from '@/config/barbecueItems';
import {
  listBarbecueInventory,
  deductBarbecueInventoryAfterSale,
  type BarbecueInventoryRow,
} from '@/lib/barbecueCenterInventory';
import { BarbecueCenterA4Preview } from './BarbecueCenterA4Bill';

interface BbqCartRow {
  id: number;
  name_urdu: string;
  weight_kg: number;
  rate: number;
  cost_price: number;
}

const URDU_DAY_SUGGESTIONS = ['پیر', 'منگل', 'بدھ', 'جمعرات', 'جمعہ', 'ہفتہ', 'اتوار'];

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function fmtMoney(n: number): string {
  const val = Number(n || 0);
  if (!Number.isFinite(val)) return '0';
  return val % 1 === 0
    ? val.toLocaleString('en-PK', { maximumFractionDigits: 0 })
    : val.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function BarbecueCenterPOS() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();

  // Search filter (Urdu text match only)
  const [search, setSearch] = useState('');

  // Inventory rows keyed strictly by item_name_urdu (includes 16 defaults + custom added items)
  const [inventoryRows, setInventoryRows] = useState<BarbecueInventoryRow[]>([]);
  const [inventoryMap, setInventoryMap] = useState<Map<string, number>>(new Map());
  const [costMap, setCostMap] = useState<Map<string, number>>(new Map());
  const [loadingInv, setLoadingInv] = useState(false);

  // Cart rows (each row maps to one of the 16 hardcoded items)
  const [cart, setCart] = useState<BbqCartRow[]>([]);

  // Top Booking Form fields
  const [partyName, setPartyName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [program, setProgram] = useState('');
  const [afrad, setAfrad] = useState('');
  const [din, setDin] = useState('');
  const [tareekh, setTareekh] = useState(todayIsoDate());
  const [eventBaraat, setEventBaraat] = useState(false);
  const [eventWalima, setEventWalima] = useState(false);
  const [eventParty, setEventParty] = useState(false);
  const [bamaqam, setBamaqam] = useState('');
  const [showCustomerModal, setShowCustomerModal] = useState(false);

  // Footer financial state
  const [advanceInput, setAdvanceInput] = useState<string>('0');

  // Sale status / feedback
  const [isSaving, setIsSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [previewOrder, setPreviewOrder] = useState<BarbecueOrderPayload | null>(null);

  const loadInventory = async () => {
    if (!user?.email) return;
    setLoadingInv(true);
    try {
      const rows: BarbecueInventoryRow[] = await listBarbecueInventory(user.email);
      setInventoryRows(rows);
      const nextQty = new Map<string, number>();
      const nextCost = new Map<string, number>();
      for (const r of rows) {
        nextQty.set(r.item_name_urdu, Number(r.qty_kg) || 0);
        nextCost.set(r.item_name_urdu, Number(r.cost_price) || 0);
      }
      setInventoryMap(nextQty);
      setCostMap(nextCost);
    } catch (err) {
      console.error('[BarbecueCenterPOS] Failed to load inventory:', err);
    } finally {
      setLoadingInv(false);
    }
  };

  useEffect(() => {
    void loadInventory();
  }, [user?.email]);

  // Dynamic POS catalog: 16 hardcoded defaults (with DB sale_price/cost_price) + any custom added items
  const catalogItems = useMemo(() => {
    if (inventoryRows.length === 0) {
      return BARBECUE_CENTER_ITEMS.map((item) => ({
        id: item.id,
        name_urdu: item.name_urdu,
        rate: item.rate,
        cost_price: 0,
      }));
    }
    return inventoryRows.map((row, idx) => {
      const hardcoded = BARBECUE_CENTER_ITEMS.find((i) => i.name_urdu === row.item_name_urdu);
      return {
        id: hardcoded ? hardcoded.id : idx + 1,
        name_urdu: row.item_name_urdu,
        rate: Number(row.sale_price ?? (hardcoded ? hardcoded.rate : 0)),
        cost_price: Number(row.cost_price) || 0,
      };
    });
  }, [inventoryRows]);

  const filteredItems = useMemo(() => {
    const q = search.trim();
    if (!q) return catalogItems;
    return catalogItems.filter((item) => item.name_urdu.includes(q));
  }, [search, catalogItems]);

  const totalAmount = useMemo(() => {
    return cart.reduce((sum, row) => sum + (Number(row.weight_kg) || 0) * (Number(row.rate) || 0), 0);
  }, [cart]);

  const advance = Math.max(0, Number(advanceInput) || 0);
  const baqayaJaat = totalAmount - advance;

  // Low stock warnings for items currently in cart (non-blocking)
  const lowStockWarnings = useMemo(() => {
    const list: Array<{ name_urdu: string; available: number; afterSale: number }> = [];
    for (const row of cart) {
      const available = inventoryMap.get(row.name_urdu) ?? 0;
      const afterSale = Number((available - (Number(row.weight_kg) || 0)).toFixed(3));
      if (afterSale <= BARBECUE_LOW_STOCK_THRESHOLD_KG || available <= 0) {
        list.push({ name_urdu: row.name_urdu, available, afterSale });
      }
    }
    return list;
  }, [cart, inventoryMap]);

  const handleAddItem = (item: BarbecueCenterItem & { cost_price?: number }) => {
    setCart((prev) => {
      const idx = prev.findIndex((r) => r.name_urdu === item.name_urdu);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          weight_kg: Number(((Number(next[idx].weight_kg) || 0) + 1).toFixed(3)),
        };
        return next;
      }
      return [
        ...prev,
        {
          id: item.id,
          name_urdu: item.name_urdu,
          weight_kg: 1,
          rate: item.rate,
          cost_price: Number(item.cost_price ?? costMap.get(item.name_urdu) ?? 0),
        },
      ];
    });
  };

  const handleWeightChange = (nameUrdu: string, raw: string) => {
    const val = raw === '' ? 0 : Math.max(0, Number(raw) || 0);
    setCart((prev) =>
      prev.map((row) => (row.name_urdu === nameUrdu ? { ...row, weight_kg: val } : row))
    );
  };

  const handleRateChange = (nameUrdu: string, raw: string) => {
    const val = raw === '' ? 0 : Math.max(0, Number(raw) || 0);
    setCart((prev) =>
      prev.map((row) => (row.name_urdu === nameUrdu ? { ...row, rate: val } : row))
    );
  };

  const handleRemoveRow = (nameUrdu: string) => {
    setCart((prev) => prev.filter((row) => row.name_urdu !== nameUrdu));
  };

  const buildOrderPayload = (orderNumber?: number | string): BarbecueOrderPayload => {
    const items: BarbecueOrderLineItem[] = cart
      .filter((r) => Number(r.weight_kg) > 0)
      .map((r) => {
        const wt = Number(r.weight_kg) || 0;
        const rate = Number(r.rate) || 0;
        const costPrice = Number(r.cost_price ?? costMap.get(r.name_urdu) ?? 0);
        return {
          id: r.id,
          name_urdu: r.name_urdu,
          weight_kg: wt,
          rate,
          amount: Number((wt * rate).toFixed(2)),
          cost_price: costPrice,
          cost_amount: Number((wt * costPrice).toFixed(2)),
        };
      });

    const computedTotal = items.reduce((s, i) => s + i.amount, 0);
    const computedBaqaya = Number((computedTotal - advance).toFixed(2));

    const event: BarbecueOrderEventDetails = {
      partyName: partyName.trim(),
      mobileNumber: mobileNumber.trim(),
      program: program.trim(),
      afrad: afrad.trim(),
      din: din.trim(),
      tareekh: tareekh.trim(),
      eventBaraat,
      eventWalima,
      eventParty,
      bamaqam: bamaqam.trim(),
      advance,
      totalAmount: computedTotal,
      baqayaJaat: computedBaqaya,
    };

    return {
      type: 'barbecue_center_a4',
      event,
      items,
      totalAmount: computedTotal,
      advance,
      baqayaJaat: computedBaqaya,
      orderNumber,
      createdAt: Date.now(),
    };
  };

  const handleResetForm = () => {
    setCart([]);
    setPartyName('');
    setMobileNumber('');
    setProgram('');
    setAfrad('');
    setDin('');
    setTareekh(todayIsoDate());
    setEventBaraat(false);
    setEventWalima(false);
    setEventParty(false);
    setBamaqam('');
    setAdvanceInput('0');
  };

  const handleCompleteAndPrint = async () => {
    const activeItems = cart.filter((r) => Number(r.weight_kg) > 0);
    if (activeItems.length === 0) {
      setStatusBanner({
        type: 'warning',
        text: 'براہ کرم کم از کم ایک آئٹم شامل کریں (وزن 0 سے زیادہ ہو)۔',
      });
      return;
    }

    setIsSaving(true);
    setStatusBanner(null);

    try {
      const payload = buildOrderPayload();
      const notesJson = serializeBarbecueOrderNotes(payload);

      // 1. Save order in existing pos_orders table (does NOT touch global products table)
      const savedOrder = await posOrderRepo.createPaid({
        items: payload.items.map((item) => ({
          id: `bbq-${item.id}`,
          name: item.name_urdu,
          quantity: item.weight_kg,
          price: item.rate,
          // 'service' prevents posOrderRepo.createPaid from touching global products/stock_movements;
          // actual KG stock is deducted exclusively from barbecue_center_inventory below.
          type: 'service' as const,
          trackInventory: false,
        })),
        subtotal: payload.totalAmount,
        discount: 0,
        tax: 0,
        total: payload.totalAmount,
        paidAmount: payload.advance,
        paymentMethod: payload.baqayaJaat <= 0 ? 'cash' : 'advance',
        customerName: payload.event.partyName || 'Walk-in Party',
        customerPhone: payload.event.mobileNumber || undefined,
        notes: notesJson,
      });

      const printablePayload: BarbecueOrderPayload = {
        ...payload,
        orderNumber: savedOrder.orderNumber,
        createdAt: savedOrder.createdAt,
      };

      // 2. Auto-deduct sold weight from isolated barbecue_center_inventory
      //    If stock update fails, order MUST NOT fail — only log error.
      let stockNote = '';
      try {
        const deduction = await deductBarbecueInventoryAfterSale(user?.email, payload.items);
        if (deduction.errors.length > 0) {
          console.error('[BarbecueCenterPOS] Inventory deduction errors:', deduction.errors);
          stockNote = ' (Order saved; inventory sync logged warning.)';
        } else if (deduction.lowStockItems.length > 0) {
          const names = deduction.lowStockItems.map((x) => `${x.item_name_urdu} (${x.qty_kg} kg)`).join('، ');
          stockNote = ` — Stock Low: ${names}`;
        }
        await loadInventory();
      } catch (invErr) {
        console.error('[BarbecueCenterPOS] Non-fatal inventory deduction exception:', invErr);
        stockNote = ' (Order saved; inventory update skipped.)';
      }

      // 3. Open Bill Preview modal (DO NOT auto-print A4 — let user choose page size first)
      setPreviewOrder(printablePayload);

      setStatusBanner({
        type: stockNote.includes('Stock Low') || stockNote.includes('warning') ? 'warning' : 'success',
        text: `Order #${String(savedOrder.orderNumber).padStart(4, '0')} saved! Select page size and print from preview.${stockNote}`,
      });

      // Reset cart for next party order while preserving feedback banner
      handleResetForm();
    } catch (err: any) {
      console.error('[BarbecueCenterPOS] Order save failed:', err);
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Could not save order. Please try again.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const inventoryPath = location.pathname.startsWith('/auto-care')
    ? '/auto-care/inventory'
    : '/business/restaurant/inventory';
  const ordersPath = location.pathname.startsWith('/auto-care')
    ? '/auto-care/orders'
    : '/business/restaurant/orders';
  const reportsPath = location.pathname.startsWith('/auto-care')
    ? '/auto-care/reports'
    : '/business/restaurant/reports';
  const staffPath = location.pathname.startsWith('/auto-care')
    ? '/auto-care/staff'
    : '/business/restaurant/staff';
  const paymentsPath = location.pathname.startsWith('/auto-care')
    ? '/auto-care/payments'
    : '/business/restaurant/payments';
  const printSettingsPath = location.pathname.startsWith('/auto-care')
    ? '/auto-care/settings/bbq-print'
    : '/business/restaurant/settings/bbq-print';
  const launcherPath = location.pathname.startsWith('/auto-care')
    ? '/auto-care'
    : '/business/restaurant';

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-100 text-slate-900">
      {/* ── Top Bar (matches existing GENX POS shell) ── */}
      <header className="flex h-12 shrink-0 items-center justify-between bg-[#1d1d23] px-3 text-white shadow">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(launcherPath)}
            className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20 cursor-pointer"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>Apps</span>
          </button>
          <span className="hidden sm:inline text-xs font-bold tracking-wide text-red-400">
            {BARBECUE_CENTER_META.businessNameTop} — {BARBECUE_CENTER_META.businessNameSub}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(inventoryPath)}
            className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20 cursor-pointer"
          >
            <Package className="h-3.5 w-3.5 text-amber-300" />
            <span>BBQ Inventory</span>
          </button>
          <button
            type="button"
            onClick={() => navigate(ordersPath)}
            className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20 cursor-pointer"
          >
            <Receipt className="h-3.5 w-3.5 text-emerald-300" />
            <span>Orders</span>
          </button>
          <button
            type="button"
            onClick={() => navigate(reportsPath)}
            className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20 cursor-pointer"
          >
            <BarChart3 className="h-3.5 w-3.5 text-sky-300" />
            <span>Reports</span>
          </button>
          <button
            type="button"
            onClick={() => navigate(staffPath)}
            className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20 cursor-pointer"
          >
            <Users className="h-3.5 w-3.5 text-purple-300" />
            <span>Staff</span>
          </button>
          <button
            type="button"
            onClick={() => navigate(paymentsPath)}
            className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20 cursor-pointer"
            title="Vendor Payments Ledger"
          >
            <Wallet className="h-3.5 w-3.5 text-lime-300" />
            <span>Payments</span>
          </button>
          <button
            type="button"
            onClick={() => navigate(printSettingsPath)}
            className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20 cursor-pointer"
            title="Bill Print Settings"
          >
            <Settings2 className="h-3.5 w-3.5 text-red-300" />
            <span className="hidden md:inline">Print Settings</span>
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex items-center gap-1 rounded-lg bg-red-600/20 px-2.5 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-600/30 cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* ── Status Banner ── */}
      {statusBanner && (
        <div
          className={`flex items-center justify-between gap-2 px-4 py-2 text-xs font-semibold ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-b border-emerald-200'
              : statusBanner.type === 'warning'
                ? 'bg-amber-50 text-amber-900 border-b border-amber-300'
                : 'bg-red-50 text-red-800 border-b border-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusBanner.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            )}
            <span dir="auto">{statusBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ── Main Split Layout: Cart + Form (Left) | Urdu Items Grid (Right) ── */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-hidden">
        {/* LEFT PANEL: Top Booking Form + Cart Table + Footer */}
        <section className="flex w-full lg:w-[52%] xl:w-[50%] flex-col border-r border-slate-300 bg-white min-h-0">
          {/* Compact Customer Details Trigger Bar — maximizes cart vertical space */}
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-red-200 bg-red-50/50 px-3 py-2">
            <button
              type="button"
              onClick={() => setShowCustomerModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#c00000] bg-[#c00000] px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-red-800 cursor-pointer"
            >
              <UserRound className="h-3.5 w-3.5" />
              <span>Customer Details</span>
            </button>

            <div className="flex flex-1 flex-wrap items-center justify-end gap-1.5 text-[11px] min-w-0">
              {partyName.trim() ? (
                <span
                  dir="auto"
                  className="truncate max-w-[160px] rounded-full bg-white border border-red-200 px-2.5 py-0.5 font-bold text-slate-800"
                >
                  {partyName.trim()}
                </span>
              ) : (
                <span className="text-slate-500 font-medium">No customer details added</span>
              )}
              {mobileNumber.trim() && (
                <span className="rounded-full bg-white border border-red-200 px-2 py-0.5 font-semibold text-slate-700">
                  {mobileNumber.trim()}
                </span>
              )}
              {eventBaraat && (
                <span
                  className="rounded-full bg-red-100 px-2 py-0.5 font-bold text-[#c00000]"
                  style={{ fontFamily: URDU_FONT_FAMILY }}
                >
                  بارات
                </span>
              )}
              {eventWalima && (
                <span
                  className="rounded-full bg-red-100 px-2 py-0.5 font-bold text-[#c00000]"
                  style={{ fontFamily: URDU_FONT_FAMILY }}
                >
                  ولیمہ
                </span>
              )}
              {eventParty && (
                <span
                  className="rounded-full bg-red-100 px-2 py-0.5 font-bold text-[#c00000]"
                  style={{ fontFamily: URDU_FONT_FAMILY }}
                >
                  پارٹی
                </span>
              )}
            </div>
          </div>

          {/* Non-blocking Stock Low Warning Strip */}
          {lowStockWarnings.length > 0 && (
            <div className="shrink-0 flex items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-900">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              <span>
                Stock Low ({lowStockWarnings.length} item{lowStockWarnings.length > 1 ? 's' : ''}) —
                sale is allowed and will NOT be blocked.
              </span>
            </div>
          )}

          {/* Cart Table */}
          <div className="flex-1 overflow-auto min-h-0">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-[#c00000] text-white">
                <tr>
                  <th className="w-14 whitespace-nowrap px-2 py-2 text-center font-bold">Sr No</th>
                  <th className="px-2 py-2 text-right font-bold" dir="rtl">
                    Item Name (Urdu)
                  </th>
                  <th className="w-24 px-2 py-2 text-center font-bold">Weight (KG)</th>
                  <th className="w-24 px-2 py-2 text-center font-bold">Rate (Rs/KG)</th>
                  <th className="w-24 px-2 py-2 text-right font-bold">Amount</th>
                  <th className="w-9 px-1 py-2 text-center"></th>
                </tr>
              </thead>
              <tbody>
                {cart.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      <p className="text-sm font-medium">Cart is empty</p>
                      <p className="mt-1 text-xs">
                        Click any Urdu item on the right to add it to this bill.
                      </p>
                    </td>
                  </tr>
                ) : (
                  cart.map((row, idx) => {
                    const amount = (Number(row.weight_kg) || 0) * (Number(row.rate) || 0);
                    const avail = inventoryMap.get(row.name_urdu) ?? 0;
                    const isLow =
                      avail <= BARBECUE_LOW_STOCK_THRESHOLD_KG || avail - row.weight_kg < 0;

                    return (
                      <tr
                        key={row.name_urdu}
                        className="border-b border-slate-200 hover:bg-red-50/30"
                      >
                        <td className="px-2 py-2 text-center font-bold text-[#c00000]">
                          {idx + 1}
                        </td>
                        <td className="px-2 py-2 text-right" dir="rtl">
                          <div
                            className="text-sm font-bold text-slate-900 leading-relaxed"
                            style={{ fontFamily: URDU_FONT_FAMILY }}
                          >
                            {row.name_urdu}
                          </div>
                          {isLow && (
                            <span className="inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              Stock Low ({avail} kg)
                            </span>
                          )}
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={row.weight_kg === 0 ? '' : row.weight_kg}
                            onChange={(e) => handleWeightChange(row.name_urdu, e.target.value)}
                            className="w-full rounded border border-slate-300 px-1.5 py-1 text-center text-xs font-bold focus:border-[#c00000] focus:outline-none"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={row.rate}
                            onChange={(e) => handleRateChange(row.name_urdu, e.target.value)}
                            className="w-full rounded border border-slate-300 px-1.5 py-1 text-center text-xs font-bold focus:border-[#c00000] focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-2 text-right font-extrabold text-slate-900">
                          {fmtMoney(amount)}
                        </td>
                        <td className="px-1 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.name_urdu)}
                            className="rounded p-1 text-red-500 hover:bg-red-100 cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Footer Financial Summary + Actions */}
          <div className="shrink-0 border-t-2 border-[#c00000] bg-red-50/40 p-3">
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="rounded-lg border border-red-300 bg-white p-2 text-center">
                <div className="text-[11px] font-bold text-[#c00000]">
                  Total Amount (ٹوٹل رقم)
                </div>
                <div className="mt-0.5 text-lg font-black text-slate-900">
                  Rs. {fmtMoney(totalAmount)}
                </div>
              </div>

              <div className="rounded-lg border border-red-300 bg-white p-2 text-center">
                <label className="block text-[11px] font-bold text-[#c00000]">
                  Advance (ایڈوانس)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={advanceInput}
                  onChange={(e) => setAdvanceInput(e.target.value)}
                  className="mt-0.5 w-full rounded border border-red-200 px-2 py-0.5 text-center text-base font-black text-slate-900 focus:border-[#c00000] focus:outline-none"
                />
              </div>

              <div className="rounded-lg border border-red-300 bg-white p-2 text-center">
                <div className="text-[11px] font-bold text-[#c00000]">
                  Baqaya Jaat (بقایا جات)
                </div>
                <div
                  className={`mt-0.5 text-lg font-black ${
                    baqayaJaat < 0 ? 'text-emerald-700' : 'text-[#c00000]'
                  }`}
                >
                  Rs. {fmtMoney(baqayaJaat)}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetForm}
                disabled={isSaving}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>

              <button
                type="button"
                onClick={() => setPreviewOrder(buildOrderPayload())}
                disabled={cart.length === 0}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#c00000] bg-white px-3 py-2.5 text-xs font-bold text-[#c00000] hover:bg-red-50 disabled:opacity-50 cursor-pointer"
              >
                <Eye className="h-4 w-4" />
                <span>Preview Bill</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCompleteAndPrint()}
                disabled={isSaving || cart.length === 0}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#c00000] px-4 py-2.5 text-sm font-extrabold text-white shadow hover:bg-red-800 disabled:opacity-50 cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                <span>{isSaving ? 'Saving...' : 'Complete Order & Select Print Size'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT PANEL: Hardcoded 16 Urdu Item Cards (Urdu Name ONLY) */}
        <section className="flex flex-1 flex-col bg-slate-100 min-h-0">
          <div className="shrink-0 flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="اردو نام سے تلاش کریں..."
                dir="rtl"
                style={{ fontFamily: URDU_FONT_FAMILY }}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 py-1.5 pl-8 pr-3 text-sm focus:border-[#c00000] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadInventory()}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {loadingInv ? 'Refreshing...' : 'Refresh Stock'}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-4 gap-3">
              {filteredItems.map((item) => {
                const inCart = cart.find((r) => r.name_urdu === item.name_urdu);
                const availQty = inventoryMap.get(item.name_urdu) ?? 0;
                const isLowStock = availQty <= BARBECUE_LOW_STOCK_THRESHOLD_KG;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleAddItem(item)}
                    className={`group relative flex min-h-[118px] flex-col items-center justify-between rounded-xl border-2 bg-white p-3 text-center shadow-sm transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${
                      inCart
                        ? 'border-[#c00000] bg-red-50/40'
                        : 'border-slate-200 hover:border-red-400'
                    }`}
                  >
                    {/* Item Number */}
                    <div className="flex w-full items-center justify-between text-[10px]">
                      <span className="rounded bg-red-100 px-1.5 py-0.5 font-extrabold text-[#c00000]">
                        #{item.id}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-bold ${
                          isLowStock
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {isLowStock ? 'Stock Low' : `${availQty} kg`}
                      </span>
                    </div>

                    {/* EXACT Urdu Name ONLY — NO English name */}
                    <div
                      dir="rtl"
                      className="my-2 text-lg font-bold leading-loose text-slate-900 group-hover:text-[#c00000]"
                      style={{ fontFamily: URDU_FONT_FAMILY }}
                    >
                      {item.name_urdu}
                    </div>

                    {/* Rate & cart badge */}
                    <div className="flex w-full items-center justify-between border-t border-slate-100 pt-1.5 text-[11px]">
                      <span className="font-bold text-slate-600">
                        Rs. {fmtMoney(item.rate)}/kg
                      </span>
                      {inCart && (
                        <span className="rounded-full bg-[#c00000] px-2 py-0.5 text-[10px] font-extrabold text-white">
                          {inCart.weight_kg} kg
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Customer / Booking Details Popup Modal */}
      {showCustomerModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setShowCustomerModal(false)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-xl border border-red-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#c00000] px-4 py-3 text-white">
              <div className="flex items-center gap-2">
                <UserRound className="h-4 w-4" />
                <h2 className="text-sm font-extrabold">Customer Details (پارٹی تفصیلات)</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomerModal(false)}
                className="rounded-lg p-1 hover:bg-white/20 cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="mb-1 block font-bold text-[#c00000]">
                    Party Name (پارٹی نام)
                  </label>
                  <input
                    type="text"
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    placeholder="پارٹی نام لکھیں"
                    dir="auto"
                    autoFocus
                    className="w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm focus:border-[#c00000] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold text-[#c00000]">
                    Mobile Number (موبائل نمبر)
                  </label>
                  <input
                    type="text"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="0300-0000000"
                    className="w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm focus:border-[#c00000] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold text-[#c00000]">
                    Program (پروگرام)
                  </label>
                  <input
                    type="text"
                    value={program}
                    onChange={(e) => setProgram(e.target.value)}
                    placeholder="شادی / دعوت"
                    dir="auto"
                    className="w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm focus:border-[#c00000] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold text-[#c00000]">
                    Afrad (افراد)
                  </label>
                  <input
                    type="text"
                    value={afrad}
                    onChange={(e) => setAfrad(e.target.value)}
                    placeholder="مثلاً 200"
                    className="w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm focus:border-[#c00000] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold text-[#c00000]">
                    Din (دن)
                  </label>
                  <input
                    type="text"
                    list="bbq-urdu-days"
                    value={din}
                    onChange={(e) => setDin(e.target.value)}
                    placeholder="مثلاً اتوار"
                    dir="auto"
                    className="w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm focus:border-[#c00000] focus:outline-none"
                  />
                  <datalist id="bbq-urdu-days">
                    {URDU_DAY_SUGGESTIONS.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="mb-1 block font-bold text-[#c00000]">
                    Tareekh (تاریخ)
                  </label>
                  <input
                    type="date"
                    value={tareekh}
                    onChange={(e) => setTareekh(e.target.value)}
                    className="w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm focus:border-[#c00000] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block font-bold text-[#c00000]">
                    Event Type (تقریب کی قسم)
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50/40 px-4 py-2 font-bold text-[#c00000] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={eventBaraat}
                        onChange={(e) => setEventBaraat(e.target.checked)}
                        className="h-4 w-4 accent-[#c00000]"
                      />
                      <span className="text-sm" style={{ fontFamily: URDU_FONT_FAMILY }}>
                        بارات
                      </span>
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50/40 px-4 py-2 font-bold text-[#c00000] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={eventWalima}
                        onChange={(e) => setEventWalima(e.target.checked)}
                        className="h-4 w-4 accent-[#c00000]"
                      />
                      <span className="text-sm" style={{ fontFamily: URDU_FONT_FAMILY }}>
                        ولیمہ
                      </span>
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50/40 px-4 py-2 font-bold text-[#c00000] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={eventParty}
                        onChange={(e) => setEventParty(e.target.checked)}
                        className="h-4 w-4 accent-[#c00000]"
                      />
                      <span className="text-sm" style={{ fontFamily: URDU_FONT_FAMILY }}>
                        پارٹی
                      </span>
                    </label>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block font-bold text-[#c00000]">
                    Bamaqam / Location (بمقام)
                  </label>
                  <input
                    type="text"
                    value={bamaqam}
                    onChange={(e) => setBamaqam(e.target.value)}
                    placeholder="ہال / گھر کا پتہ"
                    dir="auto"
                    className="w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm focus:border-[#c00000] focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setPartyName('');
                    setMobileNumber('');
                    setProgram('');
                    setAfrad('');
                    setDin('');
                    setTareekh(todayIsoDate());
                    setEventBaraat(false);
                    setEventWalima(false);
                    setEventParty(false);
                    setBamaqam('');
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Clear Details
                </button>
                <button
                  type="button"
                  onClick={() => setShowCustomerModal(false)}
                  className="rounded-lg bg-[#c00000] px-5 py-2 text-xs font-extrabold text-white shadow hover:bg-red-800 cursor-pointer"
                >
                  Save & Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inline A4 Bill Preview Modal */}
      {previewOrder && (
        <BarbecueCenterA4Preview
          order={previewOrder}
          onClose={() => setPreviewOrder(null)}
        />
      )}
    </div>
  );
}

export default BarbecueCenterPOS;
