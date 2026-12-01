export const STORE_TIMEZONE = 'Africa/Addis_Ababa';

export function roundCurrency(value: number | string | null | undefined): number {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

export function computeMarginPercent(profit: number, revenue: number): number {
  if (!Number.isFinite(revenue) || revenue <= 0) return 0;
  return Math.round((profit / revenue) * 1000) / 10;
}

/**
 * Returns today's calendar date string (YYYY-MM-DD) in Africa/Addis_Ababa timezone.
 */
export function getStoreTodayDateString(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: STORE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

/**
 * Computes inclusive calendar days for the selected reporting period.
 * - Today / Yesterday = 1
 * - 7d / week = 7
 * - 30d = 30
 * - month = inclusive month-to-date day count in Africa/Addis_Ababa
 * - custom = (end_date - start_date) + 1 (inclusive)
 */
export function getInclusivePeriodDays(
  period: string,
  startDate?: string,
  endDate?: string,
  now = new Date()
): number {
  if (startDate && endDate) {
    const start = new Date(`${startDate}T00:00:00Z`).getTime();
    const end = new Date(`${endDate}T00:00:00Z`).getTime();
    if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
      return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
    }
  }

  if (period === 'day' || period === 'today' || period === 'yesterday') {
    return 1;
  }

  if (period === 'week' || period === '7d') {
    return 7;
  }

  if (period === 'month') {
    const todayStr = getStoreTodayDateString(now);
    const dayOfMonth = Number(todayStr.split('-')[2] || 1);
    return Math.max(1, dayOfMonth);
  }

  if (period === 'custom' && startDate && !endDate) {
    const todayStr = getStoreTodayDateString(now);
    const start = new Date(`${startDate}T00:00:00Z`).getTime();
    const end = new Date(`${todayStr}T00:00:00Z`).getTime();
    if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
      return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
    }
  }

  return 30;
}

export function formatHourLabel12h(hour24: number): string {
  if (hour24 === 0) return '12 AM';
  if (hour24 < 12) return `${hour24} AM`;
  if (hour24 === 12) return '12 PM';
  return `${hour24 - 12} PM`;
}

/**
 * Canonical SQL predicate defining an "active" (non-voided, non-cancelled, non-fully-refunded) sale.
 * Shared across Sales History, Financial Analytics > Sales, Financial Analytics > P&L,
 * Channels, Dashboard, and Cash Sessions so every Total Sales count and Avg denominator matches identically.
 */
export function getCanonicalActiveSaleFilter(saleAlias = 's'): string {
  return `(
    (${saleAlias}.payment_status IS NULL OR ${saleAlias}.payment_status NOT IN ('cancelled', 'voided', 'refunded'))
    AND NOT (
      COALESCE(${saleAlias}.total_amount, 0) > 0
      AND COALESCE(${saleAlias}.refunded_amount, 0) >= (${saleAlias}.total_amount - 0.01)
    )
    AND NOT (
      EXISTS (SELECT 1 FROM sale_items si_act WHERE si_act.sale_id = ${saleAlias}.id)
      AND (
        SELECT COALESCE(SUM(GREATEST(0, si_act.quantity - COALESCE((
          SELECT SUM(ri_act.quantity) FROM refund_items ri_act WHERE ri_act.sale_item_id = si_act.id
        ), 0))), 0)
        FROM sale_items si_act
        WHERE si_act.sale_id = ${saleAlias}.id
      ) <= 0
    )
  )`;
}

/**
 * Canonical SQL expressions (PostgreSQL NUMERIC(14, 2)) for VAT-exclusive net revenue & net COGS
 * per sale_item row, accounting for sale-level discounts and full/partial refunds.
 */
export function getCanonicalNetLineSql(
  saleAlias = 's',
  itemAlias = 'si',
  variantAlias = 'pv',
  productAlias = 'p'
) {
  const returnedQtyExpr = `COALESCE((SELECT SUM(ri.quantity) FROM refund_items ri WHERE ri.sale_item_id = ${itemAlias}.id), 0)`;
  const netQtyExpr = `GREATEST(0, ${itemAlias}.quantity - ${returnedQtyExpr})`;

  const saleDiscountFactor = `CASE
    WHEN COALESCE(${saleAlias}.subtotal, 0) > 0 THEN GREATEST(0, (${saleAlias}.subtotal - COALESCE(${saleAlias}.discount_amount, 0)) / ${saleAlias}.subtotal)
    ELSE 1
  END`;

  const saleVatFactor = `CASE
    WHEN COALESCE(${saleAlias}.tax_amount, 0) > 0
      AND (COALESCE(${saleAlias}.subtotal, 0) - COALESCE(${saleAlias}.discount_amount, 0)) > 0
    THEN 1 + COALESCE(
      NULLIF(${saleAlias}.tax_rate, 0),
      ${saleAlias}.tax_amount / NULLIF(${saleAlias}.subtotal - COALESCE(${saleAlias}.discount_amount, 0), 0)
    )
    ELSE 1
  END`;

  const itemNetRefundExpr = `COALESCE((
    SELECT SUM(
      CASE
        WHEN ri.refunded_net_amount IS NOT NULL THEN ri.refunded_net_amount
        ELSE ri.refund_amount / (${saleVatFactor})
      END
    )
    FROM refund_items ri
    WHERE ri.sale_item_id = ${itemAlias}.id
  ), 0)`;

  const lumpSumPartialRefundFactor = `CASE
    WHEN ${saleAlias}.payment_status = 'partial_refund'
      AND NOT EXISTS (
        SELECT 1 FROM refund_items ri2
        JOIN refunds rf2 ON ri2.refund_id = rf2.id
        WHERE rf2.sale_id = ${saleAlias}.id
      )
      AND COALESCE(${saleAlias}.total_amount, 0) > 0
    THEN GREATEST(0, 1 - COALESCE(${saleAlias}.refunded_amount, 0) / ${saleAlias}.total_amount)
    ELSE 1
  END`;

  const netRevenueExpr = `ROUND((GREATEST(0, ((${itemAlias}.total * (${saleDiscountFactor})) - ${itemNetRefundExpr})) * (${lumpSumPartialRefundFactor}))::numeric, 2)`;
  const unitCostExpr = `COALESCE(NULLIF(${itemAlias}.cost_price, 0), ${variantAlias}.purchase_price, ${productAlias}.purchase_price, 0)`;
  const netCostExpr = `ROUND((${netQtyExpr} * ${unitCostExpr})::numeric, 2)`;

  const validSaleFilter = getCanonicalActiveSaleFilter(saleAlias);

  return {
    netQtyExpr,
    netRevenueExpr,
    netCostExpr,
    validSaleFilter
  };
}

export interface ReplenishmentMetricsInput {
  onHandUnits: number;
  netUnitsSoldLast60Days: number;
  leadTimeDays: number;
  packSize: number;
}

export interface ReplenishmentMetricsResult {
  onHandUnits: number;
  sellsPerDay: number;
  coverLeftDays: number | null;
  targetCoverDays: number;
  targetStockUnits: number;
  orderNeededUnits: number;
  orderPacks: number;
}

/**
 * Canonical Purchases > What to order replenishment calculation:
 * - Sells / Day = Total Net Units Sold (Last 60 Days) / 60
 * - Cover Left = On Hand / Sells / Day (or null when Sells / Day == 0)
 * - Target Cover Days = 30 + Supplier Lead Time (days)
 * - Target Stock Units = Sells / Day * Target Cover Days
 * - Order Needed (Units) = max(0, ceil(Target Stock Units - On Hand Units))
 * - Order Packs = max(0, ceil(Order Needed (Units) / Pack Size))
 */
export function computeReplenishmentMetrics(input: ReplenishmentMetricsInput): ReplenishmentMetricsResult {
  const onHandUnits = Math.max(0, Number(input.onHandUnits || 0));
  const netSold60d = Math.max(0, Number(input.netUnitsSoldLast60Days || 0));
  const leadTimeDays = Math.max(0, Math.round(Number(input.leadTimeDays ?? 7)));
  const packSize = Math.max(1, Math.round(Number(input.packSize || 1)));

  const sellsPerDay = Math.round((netSold60d / 60) * 10000) / 10000;
  const coverLeftDays = sellsPerDay > 0 ? Math.round((onHandUnits / sellsPerDay) * 10) / 10 : null;
  const targetCoverDays = 30 + leadTimeDays;
  const targetStockUnits = Math.round((sellsPerDay * targetCoverDays) * 100) / 100;
  const orderNeededUnits = Math.max(0, Math.ceil(targetStockUnits - onHandUnits - 1e-9));
  const orderPacks = orderNeededUnits > 0 ? Math.max(0, Math.ceil(orderNeededUnits / packSize)) : 0;

  return {
    onHandUnits,
    sellsPerDay,
    coverLeftDays,
    targetCoverDays,
    targetStockUnits,
    orderNeededUnits,
    orderPacks
  };
}

export interface SaleRefundLineInput {
  unitNetPrice: number;
  unitCostAtSale: number;
  lineSubtotalNet: number;
  discountRatio: number;
  vatRate: number;
  refundedQty: number;
}

export function computeCanonicalLineRefund(line: SaleRefundLineInput) {
  const qty = Math.max(0, Math.round(Number(line.refundedQty || 0)));
  const vatRate = Math.max(0, Number(line.vatRate || 0));
  const discountRatio = Math.min(1, Math.max(0, Number(line.discountRatio || 0)));

  const preDiscountNetCents = Math.round(Number(line.unitNetPrice || 0) * qty * 100);
  const allocatedDiscountNetCents = Math.round(preDiscountNetCents * discountRatio);
  const refundedNetCents = Math.max(0, preDiscountNetCents - allocatedDiscountNetCents);
  const refundedVatCents = vatRate > 0 ? Math.round(refundedNetCents * vatRate) : 0;
  const refundedGrossCents = refundedNetCents + refundedVatCents;
  const returnedCogsCents = Math.round(Number(line.unitCostAtSale || 0) * qty * 100);

  return {
    refundedNet: refundedNetCents / 100,
    refundedVat: refundedVatCents / 100,
    refundedGross: refundedGrossCents / 100,
    returnedCogs: returnedCogsCents / 100
  };
}

export interface ProductTurnoverInput {
  netUnitsSold: number;
  stockQuantity: number;
  netRevenue: number;
  inclusiveDays: number;
}

export interface ProductTurnoverClassification {
  netUnitsSold: number;
  stockQuantity: number;
  netRevenue: number;
  dailySalesVelocity: number;
  turnoverRate: number;
  classification: 'fast' | 'slow' | 'normal';
}

/**
 * Canonical classification & metrics for Fast-Moving vs Slow-Moving Stock across any selected period.
 * - Daily Sales Velocity = Net Units Sold / Inclusive Period Days
 * - Turnover Rate = Net Units Sold / max(Current On-Hand Stock + Net Units Sold, 1)
 */
export function classifyProductTurnover(input: ProductTurnoverInput): ProductTurnoverClassification {
  const netUnitsSold = Math.max(0, Math.round(Number(input.netUnitsSold || 0)));
  const stockQuantity = Math.max(0, Math.round(Number(input.stockQuantity || 0)));
  const netRevenue = roundCurrency(input.netRevenue);
  const days = Math.max(1, Number(input.inclusiveDays || 1));

  const dailySalesVelocity = Math.round((netUnitsSold / days) * 10000) / 10000;
  const turnoverRate = Math.round((netUnitsSold / Math.max(stockQuantity + netUnitsSold, 1)) * 10000) / 10000;

  const minFastUnits = days <= 1 ? 1 : days <= 7 ? 2 : Math.max(3, Math.ceil(days * 0.1));
  const isFast =
    netUnitsSold > 0 &&
    (netUnitsSold >= minFastUnits || turnoverRate >= 0.25);

  const isSlow =
    stockQuantity > 0 &&
    !isFast &&
    (netUnitsSold === 0 || turnoverRate < 0.1 || netUnitsSold <= 1);

  return {
    netUnitsSold,
    stockQuantity,
    netRevenue,
    dailySalesVelocity,
    turnoverRate,
    classification: isFast ? 'fast' : isSlow ? 'slow' : 'normal'
  };
}
