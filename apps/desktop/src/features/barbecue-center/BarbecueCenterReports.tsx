/**
 * BarbecueCenterReports — Exact Sales, Cost & Profit Report for brbarbequecenter@gmail.com ONLY
 *
 * Calculates EXACT:
 *   - Total Sale (Revenue)
 *   - Total Cost (COGS = sold_weight * cost_price snapshot saved at sale time,
 *                 falling back to current cost_price in barbecue_center_inventory for older orders)
 *   - Exact Profit (Total Sale - Total Cost) & Profit Margin %
 *   - Total Advance Collected & Total Baqaya Jaat (Receivable)
 *
 * Zero impact on any other account's Reports page.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  TrendingUp,
  DollarSign,
  ShoppingBag,
  RefreshCw,
  Printer,
  Package,
  Calendar,
  Percent,
  Wallet,
  AlertTriangle,
  Eye,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Card, CardHeader, CardTitle, CardContent } from '@genx/ui/Card';
import { Button } from '@genx/ui/Button';
import { useAuth } from '@/hooks/useAuth';
import { posOrderRepo, type POSOrder } from '@/lib/auto-care-db';
import { listBarbecueInventory, type BarbecueInventoryRow } from '@/lib/barbecueCenterInventory';
import {
  BARBECUE_CENTER_META,
  URDU_FONT_FAMILY,
  parseBarbecueOrderNotes,
  type BarbecueOrderPayload,
} from '@/config/barbecueItems';
import { BarbecueCenterA4Preview } from './BarbecueCenterA4Bill';

type DateRangeType = 'today' | 'yesterday' | '7days' | 'month' | 'all' | 'custom';

function money(val: number): string {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return 'Rs. 0';
  return `Rs. ${num.toLocaleString('en-PK', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function getOrderPayload(order: POSOrder): BarbecueOrderPayload {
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
}

export function BarbecueCenterReports() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [orders, setOrders] = useState<POSOrder[]>([]);
  const [inventoryRows, setInventoryRows] = useState<BarbecueInventoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dateRange, setDateRange] = useState<DateRangeType>('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [activeTab, setActiveTab] = useState<'items' | 'orders'>('items');
  const [previewOrder, setPreviewOrder] = useState<BarbecueOrderPayload | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [allOrders, invRows] = await Promise.all([
        posOrderRepo.findAll(),
        listBarbecueInventory(user?.email),
      ]);
      setOrders(allOrders.filter((o) => o.status !== 'CANCELLED'));
      setInventoryRows(invRows);
    } catch (err) {
      console.error('[BarbecueCenterReports] Load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [user?.email]);

  const currentCostMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of inventoryRows) {
      map.set(row.item_name_urdu, Number(row.cost_price) || 0);
    }
    return map;
  }, [inventoryRows]);

  const filteredOrders = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 86400000;
    const sevenDaysAgo = startOfToday - 6 * 86400000;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    return orders.filter((order) => {
      const ts = Number(order.createdAt) || 0;
      if (dateRange === 'today') return ts >= startOfToday;
      if (dateRange === 'yesterday') return ts >= startOfYesterday && ts < startOfToday;
      if (dateRange === '7days') return ts >= sevenDaysAgo;
      if (dateRange === 'month') return ts >= startOfMonth;
      if (dateRange === 'custom') {
        if (customStart) {
          const s = new Date(customStart).setHours(0, 0, 0, 0);
          if (ts < s) return false;
        }
        if (customEnd) {
          const e = new Date(customEnd).setHours(23, 59, 59, 999);
          if (ts > e) return false;
        }
        return true;
      }
      return true;
    });
  }, [orders, dateRange, customStart, customEnd]);

  const report = useMemo(() => {
    let totalSale = 0;
    let totalCost = 0;
    let totalAdvance = 0;
    let totalBaqaya = 0;
    let totalWeightKg = 0;
    let missingCostCount = 0;

    const itemStatsMap = new Map<
      string,
      {
        name_urdu: string;
        qty_kg: number;
        sale: number;
        cost: number;
        profit: number;
        hasMissingCost: boolean;
      }
    >();

    const orderRows: Array<{
      order: POSOrder;
      payload: BarbecueOrderPayload;
      sale: number;
      cost: number;
      profit: number;
      advance: number;
      baqaya: number;
    }> = [];

    for (const order of filteredOrders) {
      const payload = getOrderPayload(order);
      let orderSale = 0;
      let orderCost = 0;

      for (const line of payload.items || []) {
        const wt = Number(line.weight_kg) || 0;
        const rate = Number(line.rate) || 0;
        const lineSale = Number(line.amount ?? wt * rate) || 0;

        // Use exact snapshot cost_price saved at sale time if available; else fallback to current DB cost_price
        const hasSnapshot =
          line.cost_price != null && Number.isFinite(Number(line.cost_price)) && Number(line.cost_price) > 0;
        const unitCost = hasSnapshot
          ? Number(line.cost_price)
          : Number(currentCostMap.get(line.name_urdu) || 0);
        const lineCost =
          line.cost_amount != null && hasSnapshot
            ? Number(line.cost_amount)
            : Number((wt * unitCost).toFixed(2));

        const lineProfit = Number((lineSale - lineCost).toFixed(2));
        if (unitCost <= 0 && wt > 0) {
          missingCostCount += 1;
        }

        orderSale += lineSale;
        orderCost += lineCost;
        totalWeightKg += wt;

        const prev = itemStatsMap.get(line.name_urdu) || {
          name_urdu: line.name_urdu,
          qty_kg: 0,
          sale: 0,
          cost: 0,
          profit: 0,
          hasMissingCost: false,
        };
        prev.qty_kg = Number((prev.qty_kg + wt).toFixed(3));
        prev.sale = Number((prev.sale + lineSale).toFixed(2));
        prev.cost = Number((prev.cost + lineCost).toFixed(2));
        prev.profit = Number((prev.profit + lineProfit).toFixed(2));
        if (unitCost <= 0 && wt > 0) prev.hasMissingCost = true;
        itemStatsMap.set(line.name_urdu, prev);
      }

      const finalOrderSale = orderSale > 0 ? orderSale : Number(payload.totalAmount) || 0;
      const orderProfit = Number((finalOrderSale - orderCost).toFixed(2));
      const orderAdvance = Number(payload.advance) || 0;
      const orderBaqaya = Number((finalOrderSale - orderAdvance).toFixed(2));

      totalSale += finalOrderSale;
      totalCost += orderCost;
      totalAdvance += orderAdvance;
      totalBaqaya += orderBaqaya;

      orderRows.push({
        order,
        payload,
        sale: finalOrderSale,
        cost: orderCost,
        profit: orderProfit,
        advance: orderAdvance,
        baqaya: orderBaqaya,
      });
    }

    const totalProfit = Number((totalSale - totalCost).toFixed(2));
    const profitMargin = totalSale > 0 ? (totalProfit / totalSale) * 100 : 0;

    const itemRows = Array.from(itemStatsMap.values()).sort((a, b) => b.sale - a.sale);
    orderRows.sort((a, b) => Number(b.order.createdAt) - Number(a.order.createdAt));

    return {
      totalSale,
      totalCost,
      totalProfit,
      profitMargin,
      totalAdvance,
      totalBaqaya,
      totalWeightKg,
      ordersCount: filteredOrders.length,
      missingCostCount,
      itemRows,
      orderRows,
    };
  }, [filteredOrders, currentCostMap]);

  const basePath = window.location.pathname.startsWith('/auto-care')
    ? '/auto-care'
    : '/business/restaurant';

  const costPct = report.totalSale > 0 ? Math.min(100, Math.max(0, (report.totalCost / report.totalSale) * 100)) : 0;
  const profitPct = report.totalSale > 0 ? Math.max(0, 100 - costPct) : 0;

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto text-slate-800">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5 text-slate-900">
            <BarChart3 className="h-6 w-6 text-[#79556f]" />
            Sales, Cost &amp; Profit Reports
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {BARBECUE_CENTER_META.businessNameTop} — {BARBECUE_CENTER_META.businessNameSub} · Exact revenue, cost of goods &amp; net profit
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => void loadData()} className="flex items-center gap-1.5">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button variant="outline" onClick={() => navigate(`${basePath}/inventory`)} className="flex items-center gap-1.5">
            <Package className="h-4 w-4 text-[#79556f]" />
            Inventory Prices
          </Button>
          <Button onClick={() => window.print()} className="bg-[#79556f] text-white hover:bg-[#63435a] flex items-center gap-1.5">
            <Printer className="h-4 w-4" />
            Print Report
          </Button>
        </div>
      </div>

      {/* ── Date Filters ── */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-3 rounded-xl border border-slate-200">
        <Calendar className="h-4 w-4 text-slate-400 mr-1" />
        {(
          [
            ['today', 'Today'],
            ['yesterday', 'Yesterday'],
            ['7days', 'Last 7 Days'],
            ['month', 'This Month'],
            ['all', 'All Time'],
            ['custom', 'Custom'],
          ] as Array<[DateRangeType, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setDateRange(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              dateRange === key
                ? 'bg-[#79556f] text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {label}
          </button>
        ))}

        {dateRange === 'custom' && (
          <div className="flex items-center gap-2 ml-2">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
            />
          </div>
        )}
      </div>

      {/* ── Missing Cost Notice ── */}
      {report.missingCostCount > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              <strong>{report.missingCostCount}</strong> sold line item(s) have <strong>Rs. 0</strong> Cost Price. Set each item&apos;s Cost Price on the Inventory page for 100% exact profit calculations.
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate(`${basePath}/inventory`)}
            className="shrink-0 font-bold underline cursor-pointer"
          >
            Set Cost Prices
          </button>
        </div>
      )}

      {/* ── Exact KPI Summary Cards ── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <Card className="border-slate-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Total Sell</span>
              <DollarSign className="h-4 w-4 text-blue-600" />
            </div>
            <div className="text-xl font-black text-slate-900 mt-1">{money(report.totalSale)}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{report.totalWeightKg} kg sold</div>
          </CardContent>
        </Card>

        <Card className="border-amber-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-amber-700 font-medium">
              <span>Total Cost</span>
              <Wallet className="h-4 w-4 text-amber-600" />
            </div>
            <div className="text-xl font-black text-amber-700 mt-1">{money(report.totalCost)}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Cost of goods sold</div>
          </CardContent>
        </Card>

        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-emerald-700 font-bold">
              <span>Exact Profit</span>
              <TrendingUp className="h-4 w-4 text-emerald-600" />
            </div>
            <div
              className={`text-xl font-black mt-1 ${
                report.totalProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {money(report.totalProfit)}
            </div>
            <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
              Sell − Cost
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Profit Margin</span>
              <Percent className="h-4 w-4 text-[#79556f]" />
            </div>
            <div className="text-xl font-black text-[#79556f] mt-1">
              {report.profitMargin.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Net margin ratio</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Advance Paid</span>
              <ShoppingBag className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="text-xl font-black text-slate-900 mt-1">{money(report.totalAdvance)}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{report.ordersCount} orders</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-rose-600 font-medium">
              <span>Baqaya Jaat</span>
              <AlertTriangle className="h-4 w-4 text-rose-500" />
            </div>
            <div className="text-xl font-black text-rose-600 mt-1">{money(report.totalBaqaya)}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Remaining balance</div>
          </CardContent>
        </Card>
      </div>

      {/* ── Visual Profit vs Cost Split Bar ── */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between text-xs font-semibold mb-2">
            <span className="text-slate-600">Revenue Composition (Sell = Cost + Profit)</span>
            <span className="text-emerald-700">
              {profitPct.toFixed(1)}% Profit · {costPct.toFixed(1)}% Cost
            </span>
          </div>
          <div className="h-3.5 w-full rounded-full bg-slate-200 overflow-hidden flex">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${profitPct}%` }}
              title={`Profit: ${money(report.totalProfit)}`}
            />
            <div
              className="h-full bg-amber-500 transition-all duration-300"
              style={{ width: `${costPct}%` }}
              title={`Cost: ${money(report.totalCost)}`}
            />
          </div>
        </CardContent>
      </Card>

      {/* ── Tabs: Item-wise | Order-wise ── */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('items')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition cursor-pointer ${
            activeTab === 'items'
              ? 'border-[#79556f] text-[#79556f]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Item-wise Sell, Cost &amp; Profit ({report.itemRows.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition cursor-pointer ${
            activeTab === 'orders'
              ? 'border-[#79556f] text-[#79556f]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Order-wise Sell, Cost &amp; Profit ({report.orderRows.length})
        </button>
      </div>

      {/* ── Tab 1: Item-wise Table ── */}
      {activeTab === 'items' && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold">Item-wise Performance</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4 text-right" dir="rtl">Item Name (Urdu)</th>
                    <th className="py-2.5 px-4 text-right">Sold Qty (KG)</th>
                    <th className="py-2.5 px-4 text-right">Total Sell</th>
                    <th className="py-2.5 px-4 text-right">Total Cost</th>
                    <th className="py-2.5 px-4 text-right">Profit</th>
                    <th className="py-2.5 px-4 text-right">Margin %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {report.itemRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        No sales recorded for this date range.
                      </td>
                    </tr>
                  ) : (
                    report.itemRows.map((row) => {
                      const margin = row.sale > 0 ? (row.profit / row.sale) * 100 : 0;
                      return (
                        <tr key={row.name_urdu} className="hover:bg-slate-50">
                          <td className="py-3 px-4 text-right" dir="rtl">
                            <span
                              className="text-sm font-bold text-slate-900"
                              style={{ fontFamily: URDU_FONT_FAMILY }}
                            >
                              {row.name_urdu}
                            </span>
                            {row.hasMissingCost && (
                              <span className="mr-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                Cost=0
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-bold">{row.qty_kg} kg</td>
                          <td className="py-3 px-4 text-right font-semibold text-slate-900">
                            {money(row.sale)}
                          </td>
                          <td className="py-3 px-4 text-right font-medium text-amber-700">
                            {money(row.cost)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-extrabold ${
                              row.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {money(row.profit)}
                          </td>
                          <td className="py-3 px-4 text-right font-semibold text-slate-600">
                            {margin.toFixed(1)}%
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {report.itemRows.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-100 border-t-2 border-slate-300 font-black text-slate-900">
                      <td className="py-3 px-4 text-right">TOTAL</td>
                      <td className="py-3 px-4 text-right">{report.totalWeightKg} kg</td>
                      <td className="py-3 px-4 text-right">{money(report.totalSale)}</td>
                      <td className="py-3 px-4 text-right text-amber-800">{money(report.totalCost)}</td>
                      <td className="py-3 px-4 text-right text-emerald-700">{money(report.totalProfit)}</td>
                      <td className="py-3 px-4 text-right">{report.profitMargin.toFixed(1)}%</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Tab 2: Order-wise Table ── */}
      {activeTab === 'orders' && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold">Order-wise Profit Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3 text-left">Order #</th>
                    <th className="py-2.5 px-3 text-left">Party Name</th>
                    <th className="py-2.5 px-3 text-left">Date</th>
                    <th className="py-2.5 px-3 text-right">Sell</th>
                    <th className="py-2.5 px-3 text-right">Cost</th>
                    <th className="py-2.5 px-3 text-right">Profit</th>
                    <th className="py-2.5 px-3 text-right">Advance</th>
                    <th className="py-2.5 px-3 text-right">Baqaya</th>
                    <th className="py-2.5 px-3 text-center">Bill</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {report.orderRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-400">
                        No orders recorded for this date range.
                      </td>
                    </tr>
                  ) : (
                    report.orderRows.map((row) => (
                      <tr key={row.order.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-bold text-[#79556f]">
                          #{String(row.order.orderNumber).padStart(4, '0')}
                        </td>
                        <td className="py-2.5 px-3 font-semibold" dir="auto">
                          {row.payload.event.partyName || row.order.customerName || '-'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {row.payload.event.tareekh ||
                            new Date(row.order.createdAt).toISOString().slice(0, 10)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold">{money(row.sale)}</td>
                        <td className="py-2.5 px-3 text-right text-amber-700">{money(row.cost)}</td>
                        <td
                          className={`py-2.5 px-3 text-right font-extrabold ${
                            row.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {money(row.profit)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-700">{money(row.advance)}</td>
                        <td className="py-2.5 px-3 text-right text-rose-600 font-semibold">
                          {money(row.baqaya)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setPreviewOrder(row.payload)}
                              className="rounded border border-slate-300 p-1 hover:bg-slate-100 cursor-pointer"
                              title="Preview A4 Bill"
                            >
                              <Eye className="h-3.5 w-3.5 text-slate-700" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPreviewOrder(row.payload)}
                              className="rounded bg-[#c00000] p-1 text-white hover:bg-red-800 cursor-pointer"
                              title="Select Page Size & Print Bill"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {previewOrder && (
        <BarbecueCenterA4Preview
          order={previewOrder}
          onClose={() => setPreviewOrder(null)}
        />
      )}
    </div>
  );
}

export default BarbecueCenterReports;
