import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../api.ts';
import { Sale, SaleItem, SalesLedgerKpis, PaymentChannel } from '../types.ts';
import { formatCurrency } from '../lib/currency.ts';
import { SkeletonTableRows } from '../components/common/SkeletonLoader.tsx';
import {
  Search,
  RotateCcw,
  Printer,
  ChevronRight,
  X,
  Calendar,
  TrendingUp,
  ShoppingBag,
  Receipt,
  CreditCard,
  Minus,
  Plus
} from 'lucide-react';

type SalesPeriodFilter = 'today' | 'week' | 'month' | 'all' | 'custom';

function formatStatusLabel(status: string): string {
  if (status === 'partial_refund') return 'Partially Refunded';
  if (status === 'refunded') return 'Refunded';
  if (status === 'voided' || status === 'cancelled') return 'Cancelled';
  return 'Completed';
}

export function SalesView() {
  const { role } = useAuth();
  const [sales, setSales] = useState<Sale[]>([]);
  const [kpis, setKpis] = useState<SalesLedgerKpis>({
    total_sales: 0,
    revenue: 0,
    items_sold: 0,
    avg_transaction: 0
  });
  const [paymentChannels, setPaymentChannels] = useState<PaymentChannel[]>([]);

  // Filter States (synced to backend SQL queries)
  const [periodFilter, setPeriodFilter] = useState<SalesPeriodFilter>('month');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Selected Sale for Detail Modal
  const [selectedSaleDetail, setSelectedSaleDetail] = useState<{
    sale: Sale;
    items: SaleItem[];
    payments: any[];
    refunds: any[];
  } | null>(null);

  // Refund Modal State
  const [showRefundModal, setShowRefundModal] = useState<boolean>(false);
  const [refundReason, setRefundReason] = useState<string>('');
  const [refundQuantities, setRefundQuantities] = useState<Record<string, number>>({});
  const [useCustomRefundAmount, setUseCustomRefundAmount] = useState<boolean>(false);
  const [customRefundAmount, setCustomRefundAmount] = useState<string>('');
  const [restockChecked, setRestockChecked] = useState<boolean>(true);
  const [isRefunding, setIsRefunding] = useState<boolean>(false);
  const [refundError, setRefundError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    api
      .getPaymentChannels(false)
      .then(list => setPaymentChannels(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadSales();
  }, [periodFilter, fromDate, toDate, debouncedSearch, paymentMethodFilter, statusFilter]);

  const loadSales = async () => {
    setIsLoading(true);
    try {
      const effectivePeriod = fromDate || toDate ? 'custom' : periodFilter;
      const data = await api.getSalesLedger({
        period: effectivePeriod,
        startDate: fromDate || undefined,
        endDate: toDate || undefined,
        paymentMethod: paymentMethodFilter,
        status: statusFilter,
        search: debouncedSearch.trim() || undefined,
        limit: 500
      });
      setSales(data.sales || []);
      setKpis(
        data.kpis || {
          total_sales: 0,
          revenue: 0,
          items_sold: 0,
          avg_transaction: 0
        }
      );
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearDates = () => {
    setFromDate('');
    setToDate('');
    setPeriodFilter('all');
  };

  const initRefundSelections = (detail: { sale: Sale; items: SaleItem[] }) => {
    const initialQty: Record<string, number> = {};
    detail.items.forEach(it => {
      const rem = it.remaining_quantity ?? Math.max(0, Number(it.quantity) - Number(it.refunded_quantity || 0));
      initialQty[it.id] = rem;
    });
    setRefundQuantities(initialQty);
    setUseCustomRefundAmount(false);
    const maxRem = Math.max(0, Number(detail.sale.total_amount || 0) - Number(detail.sale.refunded_amount || 0));
    setCustomRefundAmount(maxRem.toFixed(2));
    setRestockChecked(true);
    setRefundError(null);
  };

  const handleOpenDetail = async (saleId: string) => {
    try {
      const detail = await api.getSaleDetails(saleId);
      setSelectedSaleDetail(detail);
      initRefundSelections(detail);
    } catch (err: any) {
      alert(err.message || 'Failed to load transaction detail');
    }
  };

  // Live deterministic refund preview matching backend integer-cent math
  const refundPreview = useMemo(() => {
    if (!selectedSaleDetail) {
      return {
        grossRefund: 0,
        vatRefund: 0,
        netRefund: 0,
        returnedCogs: 0,
        selectedUnits: 0,
        totalRemainingUnits: 0,
        willBeFullRefund: false
      };
    }

    const sale = selectedSaleDetail.sale;
    const subtotal = Number(sale.subtotal || 0);
    const discount = Number(sale.discount_amount || 0);
    const taxAmount = Number(sale.tax_amount || 0);
    const taxableBase = Math.max(0, subtotal - discount);
    const discountRatio = subtotal > 0 ? Math.min(1, Math.max(0, discount / subtotal)) : 0;
    const hasVat = taxAmount > 0 && taxableBase > 0;
    const effectiveVatRate = hasVat
      ? Number(sale.tax_rate) > 0
        ? Number(sale.tax_rate)
        : taxAmount / taxableBase
      : 0;
    const maxRefundable = Math.max(0, Number(sale.total_amount || 0) - Number(sale.refunded_amount || 0));

    let selectedUnits = 0;
    let totalRemainingUnits = 0;
    let computedNetCents = 0;
    let computedVatCents = 0;
    let computedGrossCents = 0;
    let returnedCogsCents = 0;

    selectedSaleDetail.items.forEach(it => {
      const rem = it.remaining_quantity ?? Math.max(0, Number(it.quantity) - Number(it.refunded_quantity || 0));
      totalRemainingUnits += rem;
      const q = Math.min(rem, Math.max(0, Math.round(Number(refundQuantities[it.id] || 0))));
      selectedUnits += q;

      if (q > 0) {
        const preDiscNetCents = Math.round(Number(it.unit_price || 0) * q * 100);
        const allocDiscCents = Math.round(preDiscNetCents * discountRatio);
        const lineNetCents = Math.max(0, preDiscNetCents - allocDiscCents);
        const lineVatCents = hasVat ? Math.round(lineNetCents * effectiveVatRate) : 0;
        computedNetCents += lineNetCents;
        computedVatCents += lineVatCents;
        computedGrossCents += lineNetCents + lineVatCents;
        returnedCogsCents += Math.round(Number(it.unit_cost_at_sale ?? it.cost_price ?? 0) * q * 100);
      }
    });

    const isReturningAllRemaining = totalRemainingUnits > 0 && selectedUnits === totalRemainingUnits;
    let grossRefund = isReturningAllRemaining ? maxRefundable : Math.min(maxRefundable, computedGrossCents / 100);

    if (useCustomRefundAmount) {
      const customVal = Number(customRefundAmount || 0);
      grossRefund = Math.min(maxRefundable, Math.max(0, customVal));
    }

    const vatRefund = hasVat
      ? isReturningAllRemaining && !useCustomRefundAmount
        ? Math.max(0, taxAmount - Number(sale.refunded_vat_amount || 0))
        : Math.round((grossRefund - grossRefund / (1 + effectiveVatRate)) * 100) / 100
      : 0;
    const netRefund = Math.round(Math.max(0, grossRefund - vatRefund) * 100) / 100;
    const returnedCogs = returnedCogsCents / 100;
    const willBeFullRefund = isReturningAllRemaining || grossRefund >= maxRefundable - 0.01;

    return {
      grossRefund: Math.round(grossRefund * 100) / 100,
      vatRefund: Math.round(vatRefund * 100) / 100,
      netRefund,
      returnedCogs,
      selectedUnits,
      totalRemainingUnits,
      willBeFullRefund
    };
  }, [selectedSaleDetail, refundQuantities, useCustomRefundAmount, customRefundAmount]);

  const handleConfirmRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSaleDetail) return;

    if (!refundReason.trim()) {
      setRefundError('A mandatory reason is required for processing returns.');
      return;
    }

    const selectedItemsPayload = selectedSaleDetail.items
      .map(it => {
        const rem = it.remaining_quantity ?? Math.max(0, Number(it.quantity) - Number(it.refunded_quantity || 0));
        const qty = Math.min(rem, Math.max(0, Math.round(Number(refundQuantities[it.id] || 0))));
        return {
          sale_item_id: it.id,
          variant_id: it.variant_id,
          quantity: qty,
          restock_item: restockChecked ? 1 : 0,
          refund_amount: 0
        };
      })
      .filter(it => it.quantity > 0);

    if (selectedItemsPayload.length === 0 && (!useCustomRefundAmount || refundPreview.grossRefund <= 0)) {
      setRefundError('Select at least one unit to return or specify a valid partial refund amount.');
      return;
    }

    setIsRefunding(true);
    setRefundError(null);

    try {
      await api.refundSale(selectedSaleDetail.sale.id, {
        reason: refundReason.trim(),
        refund_amount: useCustomRefundAmount ? refundPreview.grossRefund : undefined,
        restock: restockChecked,
        items: selectedItemsPayload
      });

      setShowRefundModal(false);
      setRefundReason('');
      await handleOpenDetail(selectedSaleDetail.sale.id);
      await loadSales();
    } catch (err: any) {
      setRefundError(err.message || 'Refund authorization failed');
    } finally {
      setIsRefunding(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 w-full font-sans overflow-x-hidden">
      {/* 1. Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#E5E0D8]">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-[#B89B65] font-semibold">
            {role === 'sales' ? 'Personal Register History' : 'Boutique Transaction Ledger'}
          </span>
          <h1 className="text-2xl sm:text-3xl font-sans font-semibold text-[#1A1A1A] mt-1 tracking-tight">
            {role === 'sales' ? 'My Sales History' : 'Sales History & Refunds'}
          </h1>
          <p className="text-xs text-[#716D66] mt-1">
            {role === 'sales'
              ? 'Review your processed receipts, net revenue, and tender breakdown.'
              : 'Audit store receipts, VAT-exclusive net sales, COGS, and authorized returns.'}
          </p>
        </div>
      </div>

      {/* 2. Top 4 KPI Summary Cards (Always Computed from Active Filter Criteria) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 bg-white border border-[#E5E0D8] rounded-xl shadow-2xs">
          <div className="flex items-center justify-between text-xs text-[#716D66] font-medium">
            <span>Total Sales</span>
            <Receipt className="w-4 h-4 text-[#8C8275]" />
          </div>
          <p className="text-2xl font-bold text-[#1A1A1A] font-mono tabular-nums mt-2 tracking-tight">
            {kpis.total_sales.toLocaleString()}
          </p>
          <span className="text-[11px] text-[#8C8275] block mt-0.5">
            {kpis.refunded_sales
              ? `${kpis.total_sales} active · ${kpis.refunded_sales} refunded (${kpis.total_records} total)`
              : 'Active sales in filter'}
          </span>
        </div>

        <div className="p-4 sm:p-5 bg-white border border-[#E5E0D8] rounded-xl shadow-2xs">
          <div className="flex items-center justify-between text-xs text-[#716D66] font-medium">
            <span>Revenue</span>
            <TrendingUp className="w-4 h-4 text-[#1C4E3D]" />
          </div>
          <p className="text-2xl font-bold text-[#1A1A1A] font-mono tabular-nums mt-2 tracking-tight">
            {formatCurrency(kpis.revenue)}
          </p>
          <span className="text-[11px] text-[#8C8275] block mt-0.5">Net of refunds, VAT-excl.</span>
        </div>

        <div className="p-4 sm:p-5 bg-white border border-[#E5E0D8] rounded-xl shadow-2xs">
          <div className="flex items-center justify-between text-xs text-[#716D66] font-medium">
            <span>Items Sold</span>
            <ShoppingBag className="w-4 h-4 text-[#8C8275]" />
          </div>
          <p className="text-2xl font-bold text-[#1A1A1A] font-mono tabular-nums mt-2 tracking-tight">
            {kpis.items_sold.toLocaleString()}
          </p>
          <span className="text-[11px] text-[#8C8275] block mt-0.5">Net of returned units</span>
        </div>

        <div className="p-4 sm:p-5 bg-white border border-[#E5E0D8] rounded-xl shadow-2xs">
          <div className="flex items-center justify-between text-xs text-[#716D66] font-medium">
            <span>Avg Transaction</span>
            <CreditCard className="w-4 h-4 text-[#8C8275]" />
          </div>
          <p className="text-2xl font-bold text-[#1A1A1A] font-mono tabular-nums mt-2 tracking-tight">
            {formatCurrency(kpis.avg_transaction)}
          </p>
          <span className="text-[11px] text-[#8C8275] block mt-0.5">Revenue per active sale</span>
        </div>
      </div>

      {/* 3. Filter Row (Period Presets, From / To Dates, Clear, Search, Tender, Status) */}
      <div className="bg-white border border-[#E5E0D8] rounded-xl p-3.5 sm:p-4 space-y-3 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Quick Period Presets */}
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E5E0D8] bg-[#FAF9F7] p-1 w-fit">
            {([
              { id: 'today', label: 'Today' },
              { id: 'week', label: 'This week' },
              { id: 'month', label: 'This month' },
              { id: 'all', label: 'All' }
            ] as const).map(p => {
              const active = !fromDate && !toDate && periodFilter === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                    setPeriodFilter(p.id);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1A1A1A] text-white shadow-2xs'
                      : 'text-[#59554F] hover:text-[#1A1A1A] hover:bg-white'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* From / To Date Inputs & Clear */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#8C8275]" />
              <span className="text-[11px] text-[#716D66]">From</span>
              <input
                type="date"
                value={fromDate}
                onChange={e => {
                  setFromDate(e.target.value);
                  setPeriodFilter('custom');
                }}
                className="px-2.5 py-1.5 bg-white border border-[#E5E0D8] rounded-md font-mono tabular-nums text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1C4E3D]"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-[#716D66]">To</span>
              <input
                type="date"
                value={toDate}
                onChange={e => {
                  setToDate(e.target.value);
                  setPeriodFilter('custom');
                }}
                className="px-2.5 py-1.5 bg-white border border-[#E5E0D8] rounded-md font-mono tabular-nums text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1C4E3D]"
              />
            </div>
            {(fromDate || toDate || periodFilter !== 'all' || paymentMethodFilter !== 'all' || statusFilter !== 'all' || search) && (
              <button
                type="button"
                onClick={() => {
                  handleClearDates();
                  setPaymentMethodFilter('all');
                  setStatusFilter('all');
                  setSearch('');
                }}
                className="px-2.5 py-1.5 border border-[#E5E0D8] hover:bg-[#FAF9F7] rounded-md text-xs font-medium text-[#59554F] cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Search, Payment Channel, Status */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#8C8275] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search receipt #, client name, phone, staff, or reference..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-[#FAF9F7] border border-[#E5E0D8] rounded-lg text-xs focus:outline-none focus:border-[#1C4E3D]"
            />
          </div>

          <select
            value={paymentMethodFilter}
            onChange={e => setPaymentMethodFilter(e.target.value)}
            className="bg-white border border-[#E5E0D8] rounded-lg text-xs px-3 py-2 focus:outline-none focus:border-[#1C4E3D]"
          >
            <option value="all">All Payment Channels</option>
            {paymentChannels.map(ch => (
              <option key={ch.id} value={ch.name}>
                {ch.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="bg-white border border-[#E5E0D8] rounded-lg text-xs px-3 py-2 focus:outline-none focus:border-[#1C4E3D]"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="partial_refund">Partially Refunded</option>
            <option value="refunded">Refunded</option>
          </select>
        </div>
      </div>

      {/* 4. Sales History Table */}
      <div className="bg-white border border-[#E5E0D8] rounded-xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs divide-y divide-[#E5E0D8]">
            <thead className="bg-[#FAF9F7] text-[#716D66] uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Receipt #</th>
                <th className="py-3 px-4">Date & Time</th>
                {role !== 'sales' && <th className="py-3 px-4">Staff</th>}
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Channel</th>
                <th className="py-3 px-4 text-center">Net Items</th>
                <th className="py-3 px-4 text-right">Net Revenue</th>
                <th className="py-3 px-4 text-right">Total (Incl. VAT)</th>
                {role !== 'sales' && <th className="py-3 px-4 text-right">Net Profit</th>}
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDE8]">
              {isLoading ? (
                <SkeletonTableRows cols={role === 'sales' ? 9 : 11} rows={6} />
              ) : sales.length === 0 ? (
                <tr>
                  <td colSpan={role === 'sales' ? 9 : 11} className="py-12 text-center text-[#716D66]">
                    No sales match the selected filters.
                  </td>
                </tr>
              ) : (
                sales.map(s => {
                  const status = s.payment_status || 'completed';
                  const netItems = s.net_items_sold ?? s.item_count ?? 0;
                  const refundedQty = s.refunded_items_qty ?? 0;
                  const netRevenue = s.net_revenue ?? Math.max(0, Number(s.subtotal || 0) - Number(s.discount_amount || 0));
                  const netTotal = s.net_total_amount ?? Math.max(0, Number(s.total_amount || 0) - Number(s.refunded_amount || 0));
                  const netProfit = s.net_profit ?? 0;

                  const badgeClass =
                    status === 'refunded' || status === 'cancelled' || status === 'voided'
                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                      : status === 'partial_refund'
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200';

                  return (
                    <tr
                      key={s.id}
                      onClick={() => handleOpenDetail(s.id)}
                      className="hover:bg-[#FAF9F7] transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4 font-mono tabular-nums font-medium text-[#1A1A1A] whitespace-nowrap">
                        {s.receipt_number}
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums text-[#716D66] whitespace-nowrap">
                        {new Date(s.created_at).toLocaleDateString()} {new Date(s.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>

                      {role !== 'sales' && (
                        <td className="py-3.5 px-4 text-[#1A1A1A] font-medium whitespace-nowrap">
                          {s.cashier_name || 'Staff'}
                        </td>
                      )}

                      <td className="py-3.5 px-4 text-[#59554F] whitespace-nowrap">
                        {s.customer_name ? (
                          <span className="font-medium text-[#1A1A1A]">{s.customer_name}</span>
                        ) : (
                          <span className="text-[#8C8275] italic">Walk-In</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-[#59554F] whitespace-nowrap">
                        <span>{s.payment_channel_name || s.payment_method}</span>
                        {s.payment_reference && (
                          <span className="block text-[10px] font-mono text-[#8C8275]">#{s.payment_reference}</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center font-mono tabular-nums text-[#1A1A1A] whitespace-nowrap">
                        <span>{netItems}</span>
                        {refundedQty > 0 && (
                          <span className="text-[10px] text-rose-600 ml-1">(-{refundedQty})</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-[#1A1A1A] whitespace-nowrap">
                        {formatCurrency(netRevenue)}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#1A1A1A] whitespace-nowrap">
                        {formatCurrency(netTotal)}
                      </td>

                      {role !== 'sales' && (
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#16803d] whitespace-nowrap">
                          {formatCurrency(netProfit)}
                        </td>
                      )}

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${badgeClass}`}>
                          {formatStatusLabel(status)}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 text-[#1C4E3D] font-medium">
                          <span>Inspect</span>
                          <ChevronRight className="w-3.5 h-3.5" />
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

      {/* ============================================================== */}
      {/* MODAL: Transaction Details & Return/Refund Authorization       */}
      {/* ============================================================== */}
      {selectedSaleDetail && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#E5E0D8] max-w-2xl w-full p-6 space-y-5 shadow-2xl my-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-[#E5E0D8] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase tracking-wider text-[#716D66]">Transaction Slip</span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#FAF9F7] border border-[#E5E0D8] text-[#1A1A1A]">
                    {formatStatusLabel(selectedSaleDetail.sale.payment_status)}
                  </span>
                </div>
                <h3 className="font-mono text-xl font-semibold text-[#1A1A1A] mt-0.5">
                  Receipt #{selectedSaleDetail.sale.receipt_number}
                </h3>
                <p className="text-xs text-[#716D66]">
                  {new Date(selectedSaleDetail.sale.created_at).toLocaleString()} · Cashier: {selectedSaleDetail.sale.cashier_name}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="p-2 border border-[#E5E0D8] hover:bg-[#F9F8F6] rounded text-[#1A1A1A] cursor-pointer"
                  title="Print Slip"
                >
                  <Printer className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setSelectedSaleDetail(null)}
                  className="text-[#716D66] hover:text-[#1A1A1A] p-2 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {selectedSaleDetail.sale.customer_name && (
              <div className="p-3 bg-[#F9F8F6] rounded-lg border border-[#E5E0D8] text-xs">
                <span className="text-[10px] uppercase tracking-wider text-[#716D66] font-medium block">
                  VIP Client Attached
                </span>
                <p className="font-sans text-sm font-semibold text-[#1A1A1A] mt-0.5">{selectedSaleDetail.sale.customer_name}</p>
                <p className="text-[11px] font-mono text-[#716D66]">
                  {selectedSaleDetail.sale.customer_phone || selectedSaleDetail.sale.customer_email}
                </p>
              </div>
            )}

            {/* Line Items */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[#1A1A1A]">Line Items</span>
              <div className="divide-y divide-[#F0EDE8] border border-[#E5E0D8] rounded-lg overflow-hidden">
                {selectedSaleDetail.items.map((it, idx) => {
                  const retQty = Number(it.refunded_quantity || 0);
                  const netQty = it.net_quantity ?? Math.max(0, Number(it.quantity) - retQty);
                  return (
                    <div key={idx} className="p-3 bg-white flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-[#1A1A1A]">{it.product_name}</p>
                        <p className="text-[11px] font-mono tabular-nums text-[#716D66]">
                          {it.variant_details} · Sold: {it.quantity} @ {formatCurrency(it.unit_price)}
                          {retQty > 0 && <span className="text-rose-600 font-semibold ml-1.5">· Returned: {retQty} · Net: {netQty}</span>}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono tabular-nums font-semibold text-[#1A1A1A] block">
                          {formatCurrency(it.net_revenue ?? it.total)}
                        </span>
                        {role !== 'sales' && (
                          <span className="text-[10px] font-mono tabular-nums text-[#716D66] block">
                            COGS: {formatCurrency(it.net_cogs ?? 0)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Canonical Net Accounting Breakdown */}
            <div className="p-4 bg-[#FAF9F7] border border-[#E5E0D8] rounded-lg space-y-1.5 text-xs">
              <div className="flex justify-between text-[#716D66]">
                <span>Original Subtotal</span>
                <span className="font-mono tabular-nums font-medium">{formatCurrency(selectedSaleDetail.sale.subtotal)}</span>
              </div>
              {Number(selectedSaleDetail.sale.discount_amount || 0) > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums font-medium">
                    -{formatCurrency(selectedSaleDetail.sale.discount_amount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-[#716D66]">
                <span>Original VAT ({Math.round(Number(selectedSaleDetail.sale.tax_rate || 0) * 100)}%)</span>
                <span className="font-mono tabular-nums font-medium">{formatCurrency(selectedSaleDetail.sale.tax_amount)}</span>
              </div>
              <div className="flex justify-between text-[#1A1A1A] font-semibold">
                <span>Original Total Paid</span>
                <span className="font-mono tabular-nums">{formatCurrency(selectedSaleDetail.sale.total_amount)}</span>
              </div>

              {Number(selectedSaleDetail.sale.refunded_amount || 0) > 0 && (
                <div className="pt-2 mt-1 border-t border-rose-200 space-y-1 text-rose-700">
                  <div className="flex justify-between font-semibold">
                    <span>Total Gross Refunded</span>
                    <span className="font-mono tabular-nums">-{formatCurrency(selectedSaleDetail.sale.refunded_amount)}</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span>Refunded Net Revenue (VAT-Excl.)</span>
                    <span className="font-mono tabular-nums">
                      -{formatCurrency(selectedSaleDetail.sale.refunded_net_revenue || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span>Refunded VAT Adjustment</span>
                    <span className="font-mono tabular-nums">
                      -{formatCurrency(selectedSaleDetail.sale.refunded_vat_amount || 0)}
                    </span>
                  </div>
                </div>
              )}

              <div className="pt-2 mt-1 border-t border-[#E5E0D8] space-y-1">
                <div className="flex justify-between font-bold text-[#1A1A1A]">
                  <span>Net Items Sold</span>
                  <span className="font-mono tabular-nums">
                    {selectedSaleDetail.sale.net_items_sold ?? selectedSaleDetail.sale.original_items_sold ?? 0} units
                  </span>
                </div>
                <div className="flex justify-between font-bold text-[#1A1A1A]">
                  <span>Net Revenue (VAT-Excl.)</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(selectedSaleDetail.sale.net_revenue ?? 0)}
                  </span>
                </div>
                {role !== 'sales' && (
                  <>
                    <div className="flex justify-between text-[#59554F]">
                      <span>Net COGS</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(selectedSaleDetail.sale.net_cogs ?? 0)}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold text-[#16803d]">
                      <span>Net Profit</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(selectedSaleDetail.sale.net_profit ?? 0)}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Refund History */}
            {selectedSaleDetail.refunds && selectedSaleDetail.refunds.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-[#1A1A1A]">Authorized Return Record</span>
                {selectedSaleDetail.refunds.map(r => (
                  <div key={r.id} className="p-3 bg-rose-50/70 border border-rose-200 rounded-lg text-xs space-y-1">
                    <div className="flex justify-between font-semibold text-rose-800">
                      <span className="font-mono tabular-nums">Gross Refund: {formatCurrency(r.refund_amount)}</span>
                      <span>By {r.authorized_by_name}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] font-mono tabular-nums text-rose-700">
                      <span>Net Rev: {formatCurrency(r.refunded_net_amount || 0)}</span>
                      <span>VAT: {formatCurrency(r.refunded_vat_amount || 0)}</span>
                      {role !== 'sales' && <span>Returned COGS: {formatCurrency(r.returned_cogs || 0)}</span>}
                    </div>
                    <p className="text-[11px] text-rose-700 italic">&ldquo;{r.reason}&rdquo;</p>
                  </div>
                ))}
              </div>
            )}

            {/* Actions */}
            <div className="flex justify-between items-center pt-3 border-t border-[#E5E0D8]">
              {role !== 'sales' && selectedSaleDetail.sale.payment_status !== 'refunded' ? (
                <button
                  onClick={() => {
                    initRefundSelections(selectedSaleDetail);
                    setShowRefundModal(true);
                  }}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Authorize Return / Refund</span>
                </button>
              ) : (
                <div />
              )}

              <button
                onClick={() => setSelectedSaleDetail(null)}
                className="px-4 py-2 border border-[#E5E0D8] rounded-lg text-xs hover:bg-[#F9F8F6] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: Authorized Partial / Full Return & Refund Workflow      */}
      {/* ============================================================== */}
      {showRefundModal && selectedSaleDetail && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#E5E0D8] max-w-lg w-full p-6 space-y-4 shadow-xl my-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-rose-700 font-semibold">
                  Store Person / Admin Override
                </span>
                <h3 className="font-sans text-lg font-semibold text-[#1A1A1A]">Authorize Customer Return</h3>
              </div>
              <button
                onClick={() => setShowRefundModal(false)}
                className="text-[#716D66] hover:text-[#1A1A1A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {refundError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs">
                {refundError}
              </div>
            )}

            <form onSubmit={handleConfirmRefund} className="space-y-4 text-xs">
              {/* Per-Item Return Quantity Selection */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#1A1A1A]">Select Items & Quantities to Return</label>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        const all: Record<string, number> = {};
                        selectedSaleDetail.items.forEach(it => {
                          all[it.id] = it.remaining_quantity ?? Math.max(0, Number(it.quantity) - Number(it.refunded_quantity || 0));
                        });
                        setRefundQuantities(all);
                        setUseCustomRefundAmount(false);
                      }}
                      className="text-[#1C4E3D] underline cursor-pointer font-medium"
                    >
                      All remaining
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const none: Record<string, number> = {};
                        selectedSaleDetail.items.forEach(it => {
                          none[it.id] = 0;
                        });
                        setRefundQuantities(none);
                      }}
                      className="text-[#716D66] underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[#F0EDE8] border border-[#E5E0D8] rounded-lg max-h-48 overflow-y-auto">
                  {selectedSaleDetail.items.map(it => {
                    const rem = it.remaining_quantity ?? Math.max(0, Number(it.quantity) - Number(it.refunded_quantity || 0));
                    const qty = refundQuantities[it.id] ?? 0;
                    return (
                      <div key={it.id} className="p-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-[#1A1A1A] truncate">{it.product_name}</p>
                          <span className="text-[11px] font-mono tabular-nums text-[#716D66]">
                            Remaining: {rem} of {it.quantity} @ {formatCurrency(it.unit_price)}
                          </span>
                        </div>
                        <div className="flex items-center border border-[#E5E0D8] rounded bg-[#FAF9F7] shrink-0">
                          <button
                            type="button"
                            disabled={qty <= 0}
                            onClick={() => setRefundQuantities(prev => ({ ...prev, [it.id]: Math.max(0, (prev[it.id] ?? 0) - 1) }))}
                            className="p-1.5 text-[#59554F] hover:text-[#1A1A1A] disabled:opacity-40 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-2.5 font-mono tabular-nums font-semibold text-[#1A1A1A]">{qty}</span>
                          <button
                            type="button"
                            disabled={qty >= rem}
                            onClick={() => setRefundQuantities(prev => ({ ...prev, [it.id]: Math.min(rem, (prev[it.id] ?? 0) + 1) }))}
                            className="p-1.5 text-[#59554F] hover:text-[#1A1A1A] disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Optional Custom Amount Override */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer select-none text-[#59554F]">
                  <input
                    type="checkbox"
                    checked={useCustomRefundAmount}
                    onChange={e => setUseCustomRefundAmount(e.target.checked)}
                    className="rounded border-[#D8D2C7] text-[#1C4E3D] focus:ring-0 cursor-pointer"
                  />
                  <span>Override with custom partial gross refund amount (ETB)</span>
                </label>

                {useCustomRefundAmount && (
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={Math.max(0, Number(selectedSaleDetail.sale.total_amount || 0) - Number(selectedSaleDetail.sale.refunded_amount || 0))}
                    value={customRefundAmount}
                    onChange={e => setCustomRefundAmount(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded-lg font-mono tabular-nums text-sm font-bold focus:outline-none focus:border-rose-500"
                  />
                )}
              </div>

              {/* Deterministic Refund Accounting Summary Preview */}
              <div className="p-3.5 bg-[#FAF9F7] border border-[#E5E0D8] rounded-lg space-y-1.5">
                <div className="flex justify-between font-semibold text-[#1A1A1A]">
                  <span>Refunded Gross Amount</span>
                  <span className="font-mono tabular-nums text-rose-700">
                    {formatCurrency(refundPreview.grossRefund)}
                  </span>
                </div>
                <div className="flex justify-between text-[#716D66]">
                  <span>Refunded VAT Adjustment</span>
                  <span className="font-mono tabular-nums">{formatCurrency(refundPreview.vatRefund)}</span>
                </div>
                <div className="flex justify-between text-[#1A1A1A]">
                  <span>Refunded Net Revenue (VAT-Excl.)</span>
                  <span className="font-mono tabular-nums font-medium">{formatCurrency(refundPreview.netRefund)}</span>
                </div>
                <div className="flex justify-between text-[#716D66]">
                  <span>Returned COGS (Historical Cost)</span>
                  <span className="font-mono tabular-nums">{formatCurrency(refundPreview.returnedCogs)}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-[#E5E0D8] text-[11px]">
                  <span className="text-[#716D66]">Resulting Status</span>
                  <span className="font-semibold text-[#1A1A1A]">
                    {refundPreview.willBeFullRefund ? 'Refunded (Net = 0.00 ETB)' : 'Partially Refunded'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 p-3 bg-[#F9F8F6] rounded-lg border border-[#E5E0D8]">
                <input
                  type="checkbox"
                  id="restock-cb"
                  checked={restockChecked}
                  onChange={e => setRestockChecked(e.target.checked)}
                  className="rounded text-[#1C4E3D] focus:ring-0 cursor-pointer"
                />
                <label htmlFor="restock-cb" className="text-xs text-[#1A1A1A] cursor-pointer select-none">
                  Restock returned units ({refundPreview.selectedUnits}) into available inventory
                </label>
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">
                  Mandatory Return Reason *
                </label>
                <textarea
                  required
                  placeholder="e.g. Size exchange, damaged fastener, customer return..."
                  rows={2}
                  value={refundReason}
                  onChange={e => setRefundReason(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E0D8]">
                <button
                  type="button"
                  onClick={() => setShowRefundModal(false)}
                  className="px-4 py-2 border border-[#E5E0D8] rounded-lg hover:bg-[#F9F8F6] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRefunding}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isRefunding ? 'Processing...' : 'Authorize Refund & Restock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
export default SalesView;
