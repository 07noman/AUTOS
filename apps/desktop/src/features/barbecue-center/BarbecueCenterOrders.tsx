/**
 * BarbecueCenterOrders — Dedicated Orders & A4 Reprint History for brbarbequecenter@gmail.com ONLY
 *
 * Reads saved orders from existing pos_orders table and reprints them
 * using the exact Red A4 Barbecue Center template.
 *
 * Includes Edit / Concession modal, formula validation, in-place order update
 * with preserved Edit History, and Updated Bill preview/print — strictly scoped
 * to tenant/user brbarbequecenter@gmail.com.
 */

import React, { useEffect, useState } from 'react';
import {
  Eye,
  Printer,
  RefreshCw,
  ShoppingCart,
  ArrowLeft,
  Pencil,
  X,
  History,
  AlertCircle,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { posOrderRepo, type POSOrder } from '@/lib/auto-care-db';
import { getDatabase, getCurrentTenantId } from '@/lib/db';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import {
  BARBECUE_CENTER_EMAIL,
  BARBECUE_CENTER_META,
  parseBarbecueOrderNotes,
  serializeBarbecueOrderNotes,
} from '@/config/barbecueItems';
import {
  BarbecueCenterA4Preview,
  type BarbecueEditHistoryEntry,
  type BarbecuePrintableOrder,
} from './BarbecueCenterA4Bill';
import { useBarbecueCenterFlag } from './useBarbecueCenterFlag';

const CONCESSION_REASONS = [
  'Party Discount',
  'Goodwill',
  'Customer Complaint',
  'Owner Approved',
  'Other',
] as const;

function fmtMoney(n: number): string {
  const val = Number(n || 0);
  if (!Number.isFinite(val)) return '0';
  return val % 1 === 0
    ? val.toLocaleString('en-PK', { maximumFractionDigits: 0 })
    : val.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDateTime(ts: number | string | undefined): string {
  if (!ts) return '-';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-PK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function roundMoney(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

export function BarbecueCenterOrders() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isBarbecueCenter } = useBarbecueCenterFlag();

  // Strict tenant guard — Edit / Concession and Edit History ONLY for brbarbequecenter@gmail.com
  const isTargetTenant = Boolean(
    isBarbecueCenter &&
      user?.email &&
      user.email.trim().toLowerCase() === BARBECUE_CENTER_EMAIL
  );

  const [orders, setOrders] = useState<POSOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewOrder, setPreviewOrder] = useState<BarbecuePrintableOrder | null>(null);

  // Edit / Concession modal state
  const [editingOrder, setEditingOrder] = useState<POSOrder | null>(null);
  const [editAdvance, setEditAdvance] = useState<string>('0');
  const [editConcession, setEditConcession] = useState<string>('0');
  const [editReason, setEditReason] = useState<string>(CONCESSION_REASONS[0]);
  const [editNote, setEditNote] = useState<string>('');
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const tenantId = getCurrentTenantId();
      if (!tenantId) {
        setOrders([]);
        return;
      }
      const list = await posOrderRepo.findAll(tenantId);
      const tenantOnly = list.filter((o) => o.tenantId === tenantId);
      setOrders(tenantOnly.sort((a, b) => Number(b.createdAt) - Number(a.createdAt)));
    } catch (err) {
      console.error('[BarbecueCenterOrders] Failed to load orders:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrders();
  }, []);

  const toBbqPayload = (order: POSOrder): BarbecuePrintableOrder => {
    const parsed = parseBarbecueOrderNotes(order.notes) as BarbecuePrintableOrder | null;
    if (parsed) {
      const totalAmount = roundMoney(Number(parsed.totalAmount ?? order.total ?? 0));
      const advance = roundMoney(Number(parsed.advance ?? order.paidAmount ?? 0));
      const concessionAmount = Math.max(0, roundMoney(Number(parsed.concessionAmount ?? 0)));
      const baqayaJaat = roundMoney(totalAmount - advance - concessionAmount);

      return {
        ...parsed,
        totalAmount,
        advance,
        concessionAmount,
        baqayaJaat,
        event: {
          ...parsed.event,
          totalAmount,
          advance,
          baqayaJaat,
        },
        orderNumber: order.orderNumber,
        createdAt: order.createdAt,
        updatedAt: parsed.updatedAt ?? (parsed.updatedBill ? order.updatedAt : undefined),
        editHistory: Array.isArray(parsed.editHistory) ? parsed.editHistory : [],
      };
    }

    const items = (order.items || []).map((it, idx) => {
      const qty = Number(it.quantity) || 0;
      const rate = Number(it.price) || 0;
      return {
        id: idx + 1,
        name_urdu: it.name,
        weight_kg: qty,
        rate,
        amount: roundMoney(qty * rate),
      };
    });
    const totalAmount = roundMoney(Number(order.total) || 0);
    const advance = roundMoney(Number(order.paidAmount) || 0);
    const baqayaJaat = roundMoney(totalAmount - advance);

    return {
      type: 'barbecue_center_a4',
      orderNumber: order.orderNumber,
      createdAt: order.createdAt,
      event: {
        partyName: order.customerName || '',
        mobileNumber: order.customerPhone || '',
        program: '',
        afrad: '',
        din: '',
        tareekh: new Date(order.createdAt).toISOString().slice(0, 10),
        eventBaraat: false,
        eventWalima: false,
        eventParty: false,
        bamaqam: '',
        advance,
        totalAmount,
        baqayaJaat,
      },
      items,
      totalAmount,
      advance,
      concessionAmount: 0,
      baqayaJaat,
      editHistory: [],
    };
  };

  const openEditModal = (order: POSOrder) => {
    if (!isTargetTenant) return;
    const tenantId = getCurrentTenantId();
    if (!tenantId || order.tenantId !== tenantId) {
      return;
    }
    const payload = toBbqPayload(order);
    setEditingOrder(order);
    setEditAdvance(String(payload.advance ?? 0));
    setEditConcession(String(payload.concessionAmount ?? 0));
    setEditReason(payload.concessionReason || CONCESSION_REASONS[0]);
    setEditNote(payload.concessionNote || '');
    setEditError(null);
  };

  const closeEditModal = () => {
    if (saving) return;
    setEditingOrder(null);
    setEditError(null);
  };

  // Derived values for the Edit / Concession modal
  const editingPayload = editingOrder ? toBbqPayload(editingOrder) : null;
  const originalTotal = editingPayload ? editingPayload.totalAmount : 0;
  const parsedAdvance = Number(editAdvance === '' ? 0 : editAdvance);
  const parsedConcession = Number(editConcession === '' ? 0 : editConcession);
  const safeAdvance = Number.isFinite(parsedAdvance) ? roundMoney(parsedAdvance) : 0;
  const safeConcession = Number.isFinite(parsedConcession) ? roundMoney(parsedConcession) : 0;
  const finalPayable = roundMoney(originalTotal - safeConcession);
  const computedBaqaya = roundMoney(originalTotal - safeAdvance - safeConcession);

  const validateEditInputs = (): string | null => {
    if (!Number.isFinite(parsedConcession) || parsedConcession < 0) {
      return 'Concession Amount cannot be negative.';
    }
    if (parsedConcession > originalTotal) {
      return `Concession Amount (Rs. ${fmtMoney(parsedConcession)}) cannot exceed Original Total (Rs. ${fmtMoney(originalTotal)}).`;
    }
    if (!Number.isFinite(parsedAdvance) || parsedAdvance < 0) {
      return 'Advance / Payment Received cannot be negative.';
    }
    if (parsedAdvance > finalPayable) {
      return `Advance (Rs. ${fmtMoney(parsedAdvance)}) cannot exceed Final Payable (Rs. ${fmtMoney(finalPayable)}).`;
    }
    return null;
  };

  const handleSaveAndPrint = async () => {
    if (!editingOrder || !editingPayload || !isTargetTenant) return;

    const tenantId = getCurrentTenantId();
    if (!tenantId || editingOrder.tenantId !== tenantId) {
      setEditError('Unauthorized tenant access. Cannot update this order.');
      return;
    }

    const validationError = validateEditInputs();
    if (validationError) {
      setEditError(validationError);
      return;
    }

    setSaving(true);
    setEditError(null);

    try {
      const now = Date.now();
      const prevAdvance = roundMoney(editingPayload.advance ?? 0);
      const prevConcession = roundMoney(editingPayload.concessionAmount ?? 0);
      const prevBaqaya = roundMoney(originalTotal - prevAdvance - prevConcession);

      const newAdvance = safeAdvance;
      const newConcession = safeConcession;
      const newBaqaya = roundMoney(originalTotal - newAdvance - newConcession);
      const reason = editReason.trim() || CONCESSION_REASONS[0];
      const note = editNote.trim();

      const historyEntry: BarbecueEditHistoryEntry = {
        prevTotal: originalTotal,
        prevAdvance,
        prevConcession,
        prevBaqaya,
        newAdvance,
        newConcession,
        newBaqaya,
        reason,
        note: note || undefined,
        editedBy: 'Owner',
        editedAt: now,
      };

      const existingHistory = Array.isArray(editingPayload.editHistory)
        ? editingPayload.editHistory
        : [];
      const updatedHistory = [...existingHistory, historyEntry];

      const updatedPayload: BarbecuePrintableOrder = {
        ...editingPayload,
        totalAmount: originalTotal,
        advance: newAdvance,
        concessionAmount: newConcession,
        concessionReason: reason,
        concessionNote: note || undefined,
        baqayaJaat: newBaqaya,
        updatedBill: true,
        updatedAt: now,
        editHistory: updatedHistory,
        event: {
          ...editingPayload.event,
          totalAmount: originalTotal,
          advance: newAdvance,
          baqayaJaat: newBaqaya,
        },
      };

      const serializedNotes = serializeBarbecueOrderNotes(updatedPayload);
      const paymentMethod = newBaqaya <= 0 ? 'cash' : 'advance';

      // 1. Update same Order # record in Supabase (strictly filtered by id AND tenant_id)
      if (isSupabaseConfigured()) {
        const wrapperNotes = JSON.stringify({
          items: editingOrder.items || [],
          notes: serializedNotes,
          paidAmount: newAdvance,
          customerPhone: editingOrder.customerPhone || undefined,
          phone: editingOrder.customerPhone || undefined,
        });

        const { error: supaErr } = await supabase
          .from('pos_orders')
          .update({
            discount: newConcession,
            paid_amount: newAdvance,
            payment_method: paymentMethod,
            notes: wrapperNotes,
            updated_at: now,
          })
          .eq('id', editingOrder.id)
          .eq('tenant_id', tenantId);

        if (supaErr) {
          // Fallback without optional columns if schema differs
          const { error: fallbackErr } = await supabase
            .from('pos_orders')
            .update({
              discount: newConcession,
              payment_method: paymentMethod,
              notes: wrapperNotes,
              updated_at: now,
            })
            .eq('id', editingOrder.id)
            .eq('tenant_id', tenantId);

          if (fallbackErr) {
            console.warn('[BarbecueCenterOrders] Supabase update warning:', fallbackErr.message);
          }
        }
      }

      // 2. Update same Order # record in local SQLite (strictly filtered by id AND tenant_id)
      try {
        const db = await getDatabase();
        await db.execute(
          `UPDATE pos_orders SET paid_amount = ?, payment_method = ?, notes = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`,
          [newAdvance, paymentMethod, serializedNotes, now, editingOrder.id, tenantId]
        );
      } catch (sqliteErr) {
        console.warn('[BarbecueCenterOrders] SQLite update warning:', sqliteErr);
      }

      const updatedOrder: POSOrder = {
        ...editingOrder,
        paidAmount: newAdvance,
        paymentMethod,
        notes: serializedNotes,
        updatedAt: now,
      };

      // 3. Update tenant-scoped localStorage cache immediately
      try {
        if (typeof window !== 'undefined') {
          const cacheKey = `genx:pos_orders_cache:${tenantId}`;
          const raw = localStorage.getItem(cacheKey);
          if (raw) {
            const parsedList = JSON.parse(raw);
            if (Array.isArray(parsedList)) {
              const nextCache = parsedList.map((o: POSOrder) =>
                o && o.id === editingOrder.id && o.tenantId === tenantId ? updatedOrder : o
              );
              localStorage.setItem(cacheKey, JSON.stringify(nextCache));
            }
          }
        }
      } catch {}

      // 4. Update React state immediately (no page refresh required)
      setOrders((prev) =>
        prev.map((o) =>
          o.id === editingOrder.id && o.tenantId === tenantId ? updatedOrder : o
        )
      );

      // Close Edit modal and immediately open Updated Bill Preview for printing
      setEditingOrder(null);
      setPreviewOrder(updatedPayload);
    } catch (err) {
      console.error('[BarbecueCenterOrders] Failed to update order:', err);
      setEditError(err instanceof Error ? err.message : 'Failed to save updated bill.');
    } finally {
      setSaving(false);
    }
  };

  const renderEditHistoryPanel = (order: BarbecuePrintableOrder) => {
    if (!isTargetTenant) return null;
    const history = Array.isArray(order.editHistory) ? order.editHistory : [];
    if (history.length === 0) return null;

    return (
      <div className="max-h-32 overflow-y-auto border-t border-red-200 bg-red-50/70 px-4 py-2.5 text-xs">
        <div className="mb-1.5 flex items-center gap-1.5 font-bold text-[#c00000]">
          <History className="h-3.5 w-3.5" />
          <span>Edit History ({history.length})</span>
        </div>
        <div className="space-y-1">
          {[...history].reverse().map((h, idx) => (
            <div
              key={`${h.editedAt}-${idx}`}
              className="rounded border border-red-200/80 bg-white px-2.5 py-1.5 text-[11px] text-slate-700"
            >
              <span className="font-bold text-[#c00000]">Edit History:</span>{' '}
              Pehle Baqaya <strong>{fmtMoney(h.prevBaqaya)}</strong> tha &rarr; Ab{' '}
              <strong>{fmtMoney(h.newBaqaya)}</strong> hai | Concession{' '}
              <strong>{fmtMoney(h.newConcession)}</strong>
              {h.reason ? ` (${h.reason})` : ''} | By <strong>{h.editedBy || 'Owner'}</strong> |{' '}
              <span className="text-slate-500">{fmtDateTime(h.editedAt)}</span>
              {h.note ? (
                <div className="mt-0.5 text-[10px] text-slate-500">Note: {h.note}</div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const posPath = window.location.pathname.startsWith('/auto-care')
    ? '/auto-care/pos'
    : '/business/restaurant/pos';

  return (
    <div className="min-h-screen bg-slate-100 p-4 sm:p-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-white p-4 shadow-sm">
          <div>
            <h1 className="text-lg font-extrabold text-[#c00000]">
              {BARBECUE_CENTER_META.businessNameTop} — Orders & A4 Bills
            </h1>
            <p className="text-xs text-slate-500">
              View past orders and reprint the exact Red A4 bill
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={() => void loadOrders()}
              className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(posPath)}
              className="flex items-center gap-1.5 rounded-lg bg-[#c00000] px-3 py-2 text-xs font-bold text-white hover:bg-red-800 cursor-pointer"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              <span>New Order</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-red-200 bg-white shadow-sm">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#c00000] text-white">
                <th className="px-3 py-3 text-left font-bold">Order #</th>
                <th className="px-3 py-3 text-left font-bold">Party Name</th>
                <th className="px-3 py-3 text-left font-bold">Mobile</th>
                <th className="px-3 py-3 text-left font-bold">Date</th>
                <th className="px-3 py-3 text-right font-bold">Total</th>
                <th className="px-3 py-3 text-right font-bold">Advance</th>
                <th className="px-3 py-3 text-right font-bold">Baqaya Jaat</th>
                <th className="px-3 py-3 text-center font-bold">A4 Bill</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Loading orders...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No orders saved yet.
                  </td>
                </tr>
              ) : (
                orders.map((order) => {
                  const payload = toBbqPayload(order);
                  const concessionAmt = Number(payload.concessionAmount ?? 0);
                  return (
                    <tr
                      key={order.id}
                      className="border-b border-slate-200 hover:bg-red-50/30"
                    >
                      <td className="px-3 py-2.5 font-extrabold text-[#c00000]">
                        <div>#{String(order.orderNumber).padStart(4, '0')}</div>
                        {payload.updatedBill && (
                          <span className="mt-0.5 inline-block rounded bg-red-100 px-1.5 py-0.5 text-[9px] font-bold text-[#c00000]">
                            Updated
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-semibold" dir="auto">
                        {payload.event.partyName || order.customerName || '-'}
                      </td>
                      <td className="px-3 py-2.5">
                        {payload.event.mobileNumber || order.customerPhone || '-'}
                      </td>
                      <td className="px-3 py-2.5">
                        {payload.event.tareekh ||
                          new Date(order.createdAt).toISOString().slice(0, 10)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold">
                        Rs. {fmtMoney(payload.totalAmount)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-emerald-700">
                        Rs. {fmtMoney(payload.advance)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-[#c00000]">
                        <div>Rs. {fmtMoney(payload.baqayaJaat)}</div>
                        {concessionAmt > 0 && (
                          <div className="text-[10px] font-semibold text-slate-500">
                            Conc: Rs. {fmtMoney(concessionAmt)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="inline-flex flex-wrap items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewOrder(payload)}
                            className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2 py-1 text-[11px] font-bold text-[#c00000] hover:bg-red-50 cursor-pointer"
                          >
                            <Eye className="h-3 w-3" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewOrder(payload)}
                            className="inline-flex items-center gap-1 rounded bg-[#c00000] px-2 py-1 text-[11px] font-bold text-white hover:bg-red-800 cursor-pointer"
                          >
                            <Printer className="h-3 w-3" />
                            <span>Print Bill</span>
                          </button>
                          {isTargetTenant && (
                            <button
                              type="button"
                              onClick={() => openEditModal(order)}
                              className="inline-flex items-center gap-1 rounded border border-[#c00000] bg-red-50 px-2 py-1 text-[11px] font-bold text-[#c00000] hover:bg-[#c00000] hover:text-white transition-colors cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>Edit / Concession</span>
                            </button>
                          )}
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

      {/* Edit / Concession Modal (STRICTLY for brbarbequecenter@gmail.com) */}
      {isTargetTenant && editingOrder && editingPayload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-lg overflow-hidden rounded-xl border border-red-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#c00000] px-4 py-3 text-white">
              <div>
                <h2 className="text-sm font-extrabold">
                  Edit / Concession — #{String(editingOrder.orderNumber).padStart(4, '0')}
                </h2>
                <p className="text-[11px] text-red-100">
                  Update Advance or Concession on this order (history is preserved)
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                disabled={saving}
                className="rounded-lg border border-white/40 p-1.5 text-white hover:bg-white/15 cursor-pointer disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-4 text-xs">
              {/* Readonly info */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    Order #
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={`#${String(editingOrder.orderNumber).padStart(4, '0')}`}
                    className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 font-extrabold text-[#c00000]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    Party Name
                  </label>
                  <input
                    type="text"
                    readOnly
                    dir="auto"
                    value={editingPayload.event.partyName || editingOrder.customerName || '-'}
                    className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Original Total (Rs.)
                </label>
                <input
                  type="text"
                  readOnly
                  value={`Rs. ${fmtMoney(originalTotal)}`}
                  className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-extrabold text-slate-900"
                />
              </div>

              {/* Editable fields */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    Advance / Payment Received (Rs.)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={editAdvance}
                    onChange={(e) => {
                      setEditAdvance(e.target.value);
                      setEditError(null);
                    }}
                    className="w-full rounded-lg border border-red-300 bg-white px-3 py-2 font-bold text-emerald-700 focus:border-[#c00000] focus:outline-none focus:ring-1 focus:ring-[#c00000]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    Concession Amount (Rs.)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={editConcession}
                    onChange={(e) => {
                      setEditConcession(e.target.value);
                      setEditError(null);
                    }}
                    className="w-full rounded-lg border border-red-300 bg-white px-3 py-2 font-bold text-[#c00000] focus:border-[#c00000] focus:outline-none focus:ring-1 focus:ring-[#c00000]"
                  />
                </div>
              </div>

              {/* Auto-calculated readonly summary */}
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-red-200 bg-red-50/60 p-3">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Final Payable (Total - Concession)
                  </div>
                  <div className="mt-0.5 text-sm font-extrabold text-slate-900">
                    Rs. {fmtMoney(finalPayable)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-[#c00000]">
                    Baqaya Jaat (Auto)
                  </div>
                  <div
                    className={`mt-0.5 text-sm font-extrabold ${
                      computedBaqaya < 0 ? 'text-red-700' : 'text-[#c00000]'
                    }`}
                  >
                    Rs. {fmtMoney(computedBaqaya)}
                  </div>
                </div>
              </div>

              {/* Concession Reason Dropdown */}
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-700">
                  Concession Reason
                </label>
                <select
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-800 focus:border-[#c00000] focus:outline-none focus:ring-1 focus:ring-[#c00000]"
                >
                  {CONCESSION_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              {/* Optional Note */}
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-700">
                  Note (optional)
                </label>
                <textarea
                  rows={2}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Optional remarks for this concession / edit..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-800 focus:border-[#c00000] focus:outline-none focus:ring-1 focus:ring-[#c00000]"
                />
              </div>

              {editError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-[11px] font-bold text-red-700">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
              <button
                type="button"
                onClick={closeEditModal}
                disabled={saving}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveAndPrint()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#c00000] px-4 py-2 text-xs font-bold text-white shadow hover:bg-red-800 cursor-pointer disabled:opacity-60"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving...' : 'Save & Print Updated Bill'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {previewOrder && (
        <BarbecueCenterA4Preview
          order={previewOrder}
          onClose={() => setPreviewOrder(null)}
          footerContent={renderEditHistoryPanel(previewOrder)}
        />
      )}
    </div>
  );
}

export default BarbecueCenterOrders;
