/**
 * BarbecueCenterInventory — Dedicated Inventory Page for brbarbequecenter@gmail.com ONLY
 *
 * Uses the exact existing GENX old Inventory layout (InventoryView.tsx style):
 * - Header with "+ New Item" button (plus Refresh & Open POS)
 * - 5 KPI Metric Cards (Total Items, Custom Items, Low Stock Alerts, Out of Stock, Stock Valuation at Cost)
 * - Search bar + Stock Status dropdown filter
 * - Clean table: # | Item Name (Urdu) | Cost Price | Sales Price | On Hand (KG) | Min Stock | Status | Actions
 * - Actions: + Add Qty (manual increase), Edit (Cost Price, Sale Price, Stock KG, Min Stock KG), Delete (custom items only)
 *
 * Strictly isolated table: public.barbecue_center_inventory
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Package,
  Search,
  Plus,
  Edit2,
  Trash2,
  RefreshCw,
  ShoppingCart,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  X,
  BarChart3,
  ArrowUpDown,
} from 'lucide-react';
import { clsx } from 'clsx';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@genx/ui/Card';
import { Button } from '@genx/ui/Button';
import { Badge } from '@genx/ui/Badge';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableCell,
  TableBody,
} from '@genx/ui/Table';
import { useAuth } from '@/hooks/useAuth';
import {
  BARBECUE_LOW_STOCK_THRESHOLD_KG,
  URDU_FONT_FAMILY,
} from '@/config/barbecueItems';
import {
  addBarbecueInventoryQty,
  createBarbecueInventoryItem,
  deleteBarbecueCustomItem,
  listBarbecueInventory,
  updateBarbecueInventoryItem,
  type BarbecueInventoryRow,
} from '@/lib/barbecueCenterInventory';

function money(val: number): string {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return 'Rs. 0';
  return `Rs. ${num.toLocaleString('en-PK', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function BarbecueCenterInventory() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [rows, setRows] = useState<BarbecueInventoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [schemaNeedsUpgrade, setSchemaNeedsUpgrade] = useState(false);

  const [search, setSearch] = useState('');
  const [stockStatusFilter, setStockStatusFilter] = useState<
    'all' | 'in_stock' | 'low_stock' | 'out_of_stock'
  >('all');

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Add New Item Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCost, setNewCost] = useState('0');
  const [newSale, setNewSale] = useState('0');
  const [newQty, setNewQty] = useState('0');
  const [newMinStock, setNewMinStock] = useState(String(BARBECUE_LOW_STOCK_THRESHOLD_KG));
  const [creating, setCreating] = useState(false);

  // Edit Item Modal (Cost Price, Sale Price, Stock KG, Min Stock KG)
  const [editItem, setEditItem] = useState<BarbecueInventoryRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editCost, setEditCost] = useState('0');
  const [editSale, setEditSale] = useState('0');
  const [editQty, setEditQty] = useState('0');
  const [editMinStock, setEditMinStock] = useState(String(BARBECUE_LOW_STOCK_THRESHOLD_KG));
  const [savingEdit, setSavingEdit] = useState(false);

  // Quick Add Qty Modal
  const [adjustItem, setAdjustItem] = useState<BarbecueInventoryRow | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustSaving, setAdjustSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await listBarbecueInventory(user?.email);
      setRows(data);
      setSchemaNeedsUpgrade(Boolean(data.some((r) => r.schemaNeedsUpgrade)));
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

  const enrichedItems = useMemo(() => {
    return rows.map((row, idx) => {
      const qty = Number(row.qty_kg) || 0;
      const min = Number(row.min_stock_kg ?? BARBECUE_LOW_STOCK_THRESHOLD_KG);
      const status: 'in_stock' | 'low_stock' | 'out_of_stock' =
        qty <= 0 ? 'out_of_stock' : qty <= min ? 'low_stock' : 'in_stock';
      return {
        ...row,
        srNo: idx + 1,
        stockStatus: status,
      };
    });
  }, [rows]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedItems.filter((item) => {
      const matchesSearch = !q || item.item_name_urdu.toLowerCase().includes(q);
      const matchesStatus =
        stockStatusFilter === 'all' || item.stockStatus === stockStatusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [enrichedItems, search, stockStatusFilter]);

  const totalItems = enrichedItems.length;
  const customItemsCount = enrichedItems.filter((i) => i.is_custom).length;
  const lowStockCount = enrichedItems.filter((i) => i.stockStatus === 'low_stock').length;
  const outOfStockCount = enrichedItems.filter((i) => i.stockStatus === 'out_of_stock').length;
  const totalValuationCost = enrichedItems.reduce((sum, i) => {
    const qty = Math.max(0, Number(i.qty_kg) || 0);
    const cost = Math.max(0, Number(i.cost_price) || 0);
    return sum + qty * cost;
  }, 0);

  const openEditModal = (item: BarbecueInventoryRow) => {
    setEditItem(item);
    setEditName(item.item_name_urdu);
    setEditCost(String(item.cost_price ?? 0));
    setEditSale(String(item.sale_price ?? 0));
    setEditQty(String(item.qty_kg ?? 0));
    setEditMinStock(String(item.min_stock_kg ?? BARBECUE_LOW_STOCK_THRESHOLD_KG));
  };

  const handleSaveEdit = async () => {
    if (!editItem) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      const updated = await updateBarbecueInventoryItem(user?.email, editItem.item_name_urdu, {
        new_name_urdu: editItem.is_custom ? editName.trim() || editItem.item_name_urdu : editItem.item_name_urdu,
        cost_price: Number(editCost) || 0,
        sale_price: Number(editSale) || 0,
        qty_kg: Number(editQty) || 0,
        min_stock_kg: Number(editMinStock) || 0,
        is_custom: editItem.is_custom,
      });
      setRows((prev) =>
        prev.map((r) => (r.item_name_urdu === editItem.item_name_urdu ? updated : r))
      );
      setEditItem(null);
      setFeedback({
        type: 'success',
        message: `Updated "${updated.item_name_urdu}" — Cost: ${money(updated.cost_price)}, Sale: ${money(updated.sale_price)}, Stock: ${updated.qty_kg} kg.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Failed to update item.',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCreateItem = async () => {
    if (!newName.trim()) {
      setFeedback({ type: 'error', message: 'Please enter an Urdu item name.' });
      return;
    }
    setCreating(true);
    setFeedback(null);
    try {
      const created = await createBarbecueInventoryItem(user?.email, {
        item_name_urdu: newName.trim(),
        cost_price: Number(newCost) || 0,
        sale_price: Number(newSale) || 0,
        qty_kg: Number(newQty) || 0,
        min_stock_kg: Number(newMinStock) || BARBECUE_LOW_STOCK_THRESHOLD_KG,
      });
      setRows((prev) => [...prev, created]);
      setCreateOpen(false);
      setNewName('');
      setNewCost('0');
      setNewSale('0');
      setNewQty('0');
      setNewMinStock(String(BARBECUE_LOW_STOCK_THRESHOLD_KG));
      setFeedback({
        type: 'success',
        message: `Added new item "${created.item_name_urdu}" successfully.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Failed to add new item.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmAddQty = async () => {
    if (!adjustItem) return;
    const delta = Number(adjustDelta);
    if (!Number.isFinite(delta) || delta === 0) {
      setFeedback({ type: 'error', message: 'Please enter a valid KG quantity (non-zero).' });
      return;
    }
    setAdjustSaving(true);
    setFeedback(null);
    try {
      const updated = await addBarbecueInventoryQty(user?.email, adjustItem.item_name_urdu, delta);
      setRows((prev) =>
        prev.map((r) => (r.item_name_urdu === adjustItem.item_name_urdu ? updated : r))
      );
      setAdjustItem(null);
      setAdjustDelta('');
      setFeedback({
        type: 'success',
        message: `Stock updated for "${updated.item_name_urdu}". Available: ${updated.qty_kg} kg.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Failed to adjust stock.',
      });
    } finally {
      setAdjustSaving(false);
    }
  };

  const handleDeleteCustom = async (item: BarbecueInventoryRow) => {
    if (!item.is_custom) return;
    if (!window.confirm(`Delete custom item "${item.item_name_urdu}" from BBQ inventory?`)) {
      return;
    }
    setFeedback(null);
    try {
      await deleteBarbecueCustomItem(user?.email, item.item_name_urdu);
      setRows((prev) => prev.filter((r) => r.item_name_urdu !== item.item_name_urdu));
      setFeedback({
        type: 'success',
        message: `Deleted custom item "${item.item_name_urdu}".`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Failed to delete custom item.',
      });
    }
  };

  const basePath = window.location.pathname.startsWith('/auto-care')
    ? '/auto-care'
    : '/business/restaurant';

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto text-slate-800">
      {/* ── Page Header (Old InventoryView Layout) ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5 text-slate-900">
            <Package className="h-6 w-6 text-[#79556f]" />
            Inventory &amp; Stock Management
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            BABU RAJPUT — BAR BQ CENTER · Isolated KG stock, cost prices, sale prices &amp; profit tracking
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => void loadData()}
            className="flex items-center gap-1.5"
          >
            <RefreshCw className={clsx('h-4 w-4', loading && 'animate-spin')} />
            Refresh
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate(`${basePath}/reports`)}
            className="flex items-center gap-1.5"
          >
            <BarChart3 className="h-4 w-4 text-emerald-600" />
            Reports
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate(`${basePath}/pos`)}
            className="flex items-center gap-1.5"
          >
            <ShoppingCart className="h-4 w-4 text-[#79556f]" />
            Open POS
          </Button>
          <Button
            onClick={() => setCreateOpen(true)}
            className="bg-[#79556f] text-white hover:bg-[#63435a] shadow-sm flex items-center gap-1.5"
          >
            <Plus className="h-4 w-4" />
            + New Item
          </Button>
        </div>
      </div>

      {/* ── SQL Upgrade Reminder Banner (only if 20261221 migration not run yet) ── */}
      {schemaNeedsUpgrade && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Database upgrade needed for Cost Price, Sale Price &amp; New Items</p>
            <p className="mt-0.5">
              Please run <code className="rounded bg-amber-100 px-1 py-0.5">supabase/migrations/20261221_barbecue_center_cost_sale_price.sql</code> in Supabase SQL Editor, then click Refresh.
            </p>
          </div>
        </div>
      )}

      {/* ── Feedback Banner ── */}
      {feedback && (
        <div
          className={clsx(
            'flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-semibold',
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          )}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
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

      {/* ── 5 Metric Cards (Matches Old InventoryView Layout) ── */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500 font-medium">Total Items</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{totalItems}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">16 default + {customItemsCount} custom</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500 font-medium">Custom Items</div>
            <div className="text-2xl font-bold text-[#79556f] mt-1">{customItemsCount}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Added manually</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500 font-medium">Low Stock Alerts</div>
            <div
              className={clsx(
                'text-2xl font-bold mt-1',
                lowStockCount > 0 ? 'text-amber-600' : 'text-emerald-600'
              )}
            >
              {lowStockCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">≤ Min stock trigger</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500 font-medium">Out of Stock</div>
            <div
              className={clsx(
                'text-2xl font-bold mt-1',
                outOfStockCount > 0 ? 'text-rose-600' : 'text-emerald-600'
              )}
            >
              {outOfStockCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Zero or negative KG</div>
          </CardContent>
        </Card>

        <Card className="col-span-2 lg:col-span-1">
          <CardContent className="p-4">
            <div className="text-xs text-slate-500 font-medium">Stock Valuation (Cost)</div>
            <div className="text-xl font-bold text-emerald-700 mt-1">{money(totalValuationCost)}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Available KG × Cost Price</div>
          </CardContent>
        </Card>
      </div>

      {/* ── Filters & Search (Matches Old InventoryView Layout) ── */}
      <div className="flex flex-col md:flex-row gap-3 bg-white p-3 rounded-xl border border-slate-200">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Urdu item name… (اردو نام تلاش کریں)"
            dir="auto"
            className="w-full pl-9 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-lg outline-none focus:border-[#79556f]"
          />
        </div>

        <select
          value={stockStatusFilter}
          onChange={(e) => setStockStatusFilter(e.target.value as any)}
          className="h-10 px-3 py-1 text-sm bg-white border border-slate-200 rounded-lg outline-none focus:border-[#79556f] cursor-pointer md:w-52"
        >
          <option value="all">All Stock Status ({totalItems})</option>
          <option value="in_stock">In Stock</option>
          <option value="low_stock">Low Stock (≤ Min)</option>
          <option value="out_of_stock">Out of Stock (≤ 0)</option>
        </select>
      </div>

      {/* ── Inventory Table (Matches Old InventoryView Layout) ── */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm">
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50 text-slate-600">
              <TableHead className="w-12 text-center">#</TableHead>
              <TableHead>Item Name (Urdu)</TableHead>
              <TableHead className="text-right">Cost Price (Rs/KG)</TableHead>
              <TableHead className="text-right">Sales Price (Rs/KG)</TableHead>
              <TableHead className="text-right">Margin / KG</TableHead>
              <TableHead className="text-right">On Hand (KG)</TableHead>
              <TableHead className="text-right">Min Stock</TableHead>
              <TableHead className="text-center">Status</TableHead>
              <TableHead className="text-center">Actions</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-12 text-slate-400">
                  Loading inventory database records…
                </TableCell>
              </TableRow>
            ) : filteredItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-12 text-slate-500">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <AlertCircle className="h-8 w-8 text-slate-300" />
                    <p className="font-medium">No items match your filters</p>
                    <p className="text-xs text-slate-400">Try adjusting your search query or stock filter</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredItems.map((item) => {
                const marginPerKg = (Number(item.sale_price) || 0) - (Number(item.cost_price) || 0);
                return (
                  <TableRow
                    key={item.item_name_urdu}
                    className="hover:bg-slate-50/70 transition border-b last:border-0"
                  >
                    <TableCell className="text-center font-semibold text-slate-500">
                      {item.srNo}
                    </TableCell>

                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span
                          dir="rtl"
                          className="font-bold text-slate-900 text-base leading-relaxed"
                          style={{ fontFamily: URDU_FONT_FAMILY }}
                        >
                          {item.item_name_urdu}
                        </span>
                        {item.is_custom && (
                          <span className="rounded bg-[#fbf7fa] border border-[#e3d5df] px-1.5 py-0.5 text-[10px] font-semibold text-[#79556f]">
                            Custom
                          </span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell className="text-right font-medium text-slate-700">
                      {money(item.cost_price)}
                    </TableCell>

                    <TableCell className="text-right font-semibold text-slate-900">
                      {money(item.sale_price)}
                    </TableCell>

                    <TableCell
                      className={clsx(
                        'text-right font-semibold',
                        marginPerKg > 0
                          ? 'text-emerald-700'
                          : marginPerKg < 0
                            ? 'text-rose-600'
                            : 'text-slate-400'
                      )}
                    >
                      {money(marginPerKg)}
                    </TableCell>

                    <TableCell className="text-right font-bold text-slate-900">
                      {item.qty_kg} kg
                    </TableCell>

                    <TableCell className="text-right text-slate-500">
                      {item.min_stock_kg} kg
                    </TableCell>

                    <TableCell className="text-center">
                      {item.stockStatus === 'out_of_stock' ? (
                        <Badge variant="error">Out of Stock</Badge>
                      ) : item.stockStatus === 'low_stock' ? (
                        <Badge variant="warning">Stock Low</Badge>
                      ) : (
                        <Badge variant="success">In Stock</Badge>
                      )}
                    </TableCell>

                    <TableCell>
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustItem(item);
                            setAdjustDelta('');
                          }}
                          title="Add / Adjust Stock KG"
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                        >
                          <ArrowUpDown className="h-3.5 w-3.5" />
                          <span>Qty</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          title="Edit Cost Price, Sale Price & Stock"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>

                        {item.is_custom && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteCustom(item)}
                            title="Delete custom item"
                            className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 p-1 text-rose-600 hover:bg-rose-100 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* ── Modal 1: Add New Item ── */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#79556f] px-4 py-3 text-white">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Plus className="h-4 w-4" />
                Add New BBQ Item
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded p-1 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Item Name in Urdu (آئٹم کا اردو نام) *
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="مثلاً بیف سیخ کباب"
                  dir="rtl"
                  autoFocus
                  style={{ fontFamily: URDU_FONT_FAMILY }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-[#79556f] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Cost Price (Rs/KG)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={newCost}
                    onChange={(e) => setNewCost(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-[#79556f] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Sale Price (Rs/KG)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={newSale}
                    onChange={(e) => setNewSale(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-[#79556f] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Opening Stock (KG)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={newQty}
                    onChange={(e) => setNewQty(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-[#79556f] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Min Stock Alert (KG)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={newMinStock}
                    onChange={(e) => setNewMinStock(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-[#79556f] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <Button variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button
                  disabled={creating}
                  onClick={() => void handleCreateItem()}
                  className="bg-[#79556f] text-white hover:bg-[#63435a]"
                >
                  {creating ? 'Adding...' : 'Add Item'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal 2: Edit Item (Cost Price, Sale Price, Stock KG, Min Stock) ── */}
      {editItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setEditItem(null)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#79556f] px-4 py-3 text-white">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Edit2 className="h-4 w-4" />
                Edit Pricing &amp; Stock
              </h2>
              <button
                type="button"
                onClick={() => setEditItem(null)}
                className="rounded p-1 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Item Name (Urdu)
                </label>
                {editItem.is_custom ? (
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    dir="rtl"
                    style={{ fontFamily: URDU_FONT_FAMILY }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-[#79556f] focus:outline-none"
                  />
                ) : (
                  <div
                    dir="rtl"
                    style={{ fontFamily: URDU_FONT_FAMILY }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-base font-bold text-slate-800"
                  >
                    {editItem.item_name_urdu}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Cost Price (Rs/KG)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={editCost}
                    onChange={(e) => setEditCost(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-[#79556f] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Sale Price (Rs/KG)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={editSale}
                    onChange={(e) => setEditSale(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-[#79556f] focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800">
                Profit per KG: {money((Number(editSale) || 0) - (Number(editCost) || 0))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    On Hand Stock (KG)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={editQty}
                    onChange={(e) => setEditQty(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-[#79556f] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Min Stock Alert (KG)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={editMinStock}
                    onChange={(e) => setEditMinStock(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-[#79556f] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <Button variant="outline" onClick={() => setEditItem(null)}>
                  Cancel
                </Button>
                <Button
                  disabled={savingEdit}
                  onClick={() => void handleSaveEdit()}
                  className="bg-[#79556f] text-white hover:bg-[#63435a]"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal 3: Quick Add / Adjust Stock KG ── */}
      {adjustItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setAdjustItem(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#79556f] px-4 py-3 text-white">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <ArrowUpDown className="h-4 w-4" />
                Add / Adjust Stock KG
              </h2>
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                className="rounded p-1 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div
                dir="rtl"
                style={{ fontFamily: URDU_FONT_FAMILY }}
                className="text-center text-lg font-bold text-slate-900"
              >
                {adjustItem.item_name_urdu}
              </div>
              <div className="text-center text-slate-500">
                Current Available Stock: <strong className="text-slate-900">{adjustItem.qty_kg} kg</strong>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Quantity to Add (use negative e.g. -5 to reduce)
                </label>
                <input
                  type="number"
                  step="any"
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                  placeholder="e.g. 25"
                  autoFocus
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-center text-base font-bold focus:border-[#79556f] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <Button variant="outline" onClick={() => setAdjustItem(null)}>
                  Cancel
                </Button>
                <Button
                  disabled={adjustSaving}
                  onClick={() => void handleConfirmAddQty()}
                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  {adjustSaving ? 'Saving...' : 'Apply Stock'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default BarbecueCenterInventory;
