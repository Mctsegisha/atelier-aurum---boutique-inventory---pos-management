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
  const itemRefundAmtExpr = `COALESCE((SELECT SUM(ri.refund_amount) FROM refund_items ri WHERE ri.sale_item_id = ${itemAlias}.id), 0)`;

  const grossItemAfterItemRefund = `CASE
    WHEN ${itemRefundAmtExpr} > 0 THEN GREATEST(0, ${itemAlias}.total - ${itemRefundAmtExpr})
    ELSE ${itemAlias}.total
  END`;

  const saleDiscountFactor = `CASE
    WHEN COALESCE(${saleAlias}.subtotal, 0) > 0 THEN GREATEST(0, (${saleAlias}.subtotal - COALESCE(${saleAlias}.discount_amount, 0)) / ${saleAlias}.subtotal)
    ELSE 1
  END`;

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

  const netRevenueExpr = `ROUND(((${grossItemAfterItemRefund}) * (${saleDiscountFactor}) * (${lumpSumPartialRefundFactor}))::numeric, 2)`;
  const unitCostExpr = `COALESCE(NULLIF(${itemAlias}.cost_price, 0), ${variantAlias}.purchase_price, ${productAlias}.purchase_price, 0)`;
  const netCostExpr = `ROUND((${netQtyExpr} * ${unitCostExpr})::numeric, 2)`;

  const validSaleFilter = `(${saleAlias}.payment_status IS NULL OR ${saleAlias}.payment_status NOT IN ('cancelled', 'voided', 'refunded'))`;

  return {
    netQtyExpr,
    netRevenueExpr,
    netCostExpr,
    validSaleFilter
  };
}
