/**
 * BarbecueCenterInventory — Dedicated Inventory Page for brbarbequecenter@gmail.com ONLY
 *
 * Uses isolated Supabase table: barbecue_center_inventory
 * Every query strictly filters WHERE user_email = 'brbarbequecenter@gmail.com'.
 * Columns: Item Name (Urdu) | Available Qty (KG) | Add Qty Button
 */

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Package,
  Plus,
  RefreshCw,
  ShoppingCart,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  BARBECUE_CENTER_ITEMS,
  BARBECUE_CENTER_META,
  BARBECUE_LOW_STOCK_THRESHOLD_KG,
  URDU_FONT_FAMILY,
} from '@/config/barbecueItems';
import {
  addBarbecueInventoryQty,
  listBarbecueInventory,
  type BarbecueInventoryRow,
} from '@/lib/barbecueCenterInventory';

export function BarbecueCenterInventory() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [rows, setRows] = useState<BarbecueInventoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [addInputs, setAddInputs] = useState<Record<string, string>>({});
  const [savingItem, setSavingItem] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await listBarbecueInventory(user?.email);
      setRows(data);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Failed to load inventory.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [user?.email]);

  const handleAddQty = async (itemNameUrdu: string) => {
    const raw = addInputs[itemNameUrdu];
    const qty = Number(raw);
    if (!Number.isFinite(qty) || qty <= 0) {
      setFeedback({
        type: 'error',
        message: 'Please enter a positive KG quantity to add.',
      });
      return;
    }

    setSavingItem(itemNameUrdu);
    setFeedback(null);
    try {
      const updated = await addBarbecueInventoryQty(user?.email, itemNameUrdu, qty);
      setRows((prev) =>
        prev.map((r) => (r.item_name_urdu === itemNameUrdu ? updated : r))
      );
      setAddInputs((prev) => ({ ...prev, [itemNameUrdu]: '' }));
      setFeedback({
        type: 'success',
        message: `Added ${qty} kg to ${itemNameUrdu}. New stock: ${updated.qty_kg} kg.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Failed to update inventory.',
      });
    } finally {
      setSavingItem(null);
    }
  };

  const posPath = window.location.pathname.startsWith('/auto-care')
    ? '/auto-care/pos'
    : '/business/restaurant/pos';

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#c00000] text-white">
            <Package className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-[#c00000]">
              {BARBECUE_CENTER_META.businessNameTop} — {BARBECUE_CENTER_META.businessNameSub} Inventory
            </h1>
            <p className="text-xs text-slate-500">
              Dedicated KG stock table (isolated from global products stock)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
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
            <span>Open POS</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`mb-4 flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-red-600" />
            )}
            <span dir="auto">{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-red-200 bg-white shadow-sm">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-[#c00000] text-white">
              <th className="w-16 px-4 py-3 text-center text-xs font-bold">#</th>
              <th className="px-4 py-3 text-right text-xs font-bold" dir="rtl">
                Item Name (Urdu)
              </th>
              <th className="w-48 px-4 py-3 text-center text-xs font-bold">
                Available Qty (KG)
              </th>
              <th className="w-64 px-4 py-3 text-center text-xs font-bold">
                Add Qty (Manual Increase)
              </th>
            </tr>
          </thead>
          <tbody>
            {BARBECUE_CENTER_ITEMS.map((item) => {
              const row = rows.find((r) => r.item_name_urdu === item.name_urdu);
              const qty = Number(row?.qty_kg ?? 0);
              const isLow = qty <= BARBECUE_LOW_STOCK_THRESHOLD_KG;

              return (
                <tr
                  key={item.id}
                  className="border-b border-slate-200 hover:bg-red-50/30"
                >
                  <td className="px-4 py-3 text-center font-bold text-[#c00000]">
                    {item.id}
                  </td>
                  <td className="px-4 py-3 text-right" dir="rtl">
                    <span
                      className="text-base font-bold text-slate-900"
                      style={{ fontFamily: URDU_FONT_FAMILY }}
                    >
                      {item.name_urdu}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="inline-flex items-center gap-2">
                      <span
                        className={`text-base font-black ${
                          isLow ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {qty} kg
                      </span>
                      {isLow && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          <AlertTriangle className="h-3 w-3" />
                          Stock Low
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-center gap-2">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="KG"
                        value={addInputs[item.name_urdu] ?? ''}
                        onChange={(e) =>
                          setAddInputs((prev) => ({
                            ...prev,
                            [item.name_urdu]: e.target.value,
                          }))
                        }
                        className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-center text-xs font-bold focus:border-[#c00000] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={savingItem === item.name_urdu}
                        onClick={() => void handleAddQty(item.name_urdu)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#c00000] px-3 py-1.5 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{savingItem === item.name_urdu ? 'Adding...' : 'Add Qty'}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default BarbecueCenterInventory;
