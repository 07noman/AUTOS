/**
 * BarbecueCenterOrders — Dedicated Orders & A4 Reprint History for brbarbequecenter@gmail.com ONLY
 *
 * Reads saved orders from existing pos_orders table and reprints them
 * using the exact Red A4 Barbecue Center template.
 */

import React, { useEffect, useState } from 'react';
import { Eye, Printer, RefreshCw, ShoppingCart, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { posOrderRepo, type POSOrder } from '@/lib/auto-care-db';
import {
  BARBECUE_CENTER_META,
  parseBarbecueOrderNotes,
  type BarbecueOrderPayload,
} from '@/config/barbecueItems';
import {
  BarbecueCenterA4Preview,
  printBarbecueCenterA4Bill,
} from './BarbecueCenterA4Bill';

function fmtMoney(n: number): string {
  const val = Number(n || 0);
  if (!Number.isFinite(val)) return '0';
  return val % 1 === 0
    ? val.toLocaleString('en-PK', { maximumFractionDigits: 0 })
    : val.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function BarbecueCenterOrders() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<POSOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewOrder, setPreviewOrder] = useState<BarbecueOrderPayload | null>(null);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const list = await posOrderRepo.findAll();
      setOrders(list.sort((a, b) => Number(b.createdAt) - Number(a.createdAt)));
    } catch (err) {
      console.error('[BarbecueCenterOrders] Failed to load orders:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrders();
  }, []);

  const toBbqPayload = (order: POSOrder): BarbecueOrderPayload => {
    const parsed = parseBarbecueOrderNotes(order.notes);
    if (parsed) {
      return {
        ...parsed,
        orderNumber: order.orderNumber,
        createdAt: order.createdAt,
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
        amount: Number((qty * rate).toFixed(2)),
      };
    });
    const totalAmount = Number(order.total) || 0;
    const advance = Number(order.paidAmount) || 0;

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
        baqayaJaat: totalAmount - advance,
      },
      items,
      totalAmount,
      advance,
      baqayaJaat: totalAmount - advance,
    };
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

        <div className="overflow-hidden rounded-xl border border-red-200 bg-white shadow-sm">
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
                  return (
                    <tr
                      key={order.id}
                      className="border-b border-slate-200 hover:bg-red-50/30"
                    >
                      <td className="px-3 py-2.5 font-extrabold text-[#c00000]">
                        #{String(order.orderNumber).padStart(4, '0')}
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
                        Rs. {fmtMoney(payload.baqayaJaat)}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="inline-flex items-center gap-1.5">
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
                            onClick={() => printBarbecueCenterA4Bill(payload)}
                            className="inline-flex items-center gap-1 rounded bg-[#c00000] px-2 py-1 text-[11px] font-bold text-white hover:bg-red-800 cursor-pointer"
                          >
                            <Printer className="h-3 w-3" />
                            <span>Print A4</span>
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

      {previewOrder && (
        <BarbecueCenterA4Preview
          order={previewOrder}
          onClose={() => setPreviewOrder(null)}
        />
      )}
    </div>
  );
}

export default BarbecueCenterOrders;
