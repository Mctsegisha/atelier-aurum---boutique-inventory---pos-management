import { db } from '../../database/connection.js';
import { STORE_TIMEZONE, getCanonicalNetLineSql, roundCurrency } from '../reports/reports.helpers.js';

export interface SalesListFilters {
  cashierId?: string;
  paymentMethod?: string;
  status?: string;
  period?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  limit?: number;
}

export class SalesRepository {
  private buildWhereClause(filters: SalesListFilters): { whereSql: string; params: any[] } {
    const clauses: string[] = ['1=1'];
    const params: any[] = [];
    const localDateExpr = `(s.created_at AT TIME ZONE '${STORE_TIMEZONE}')::date`;
    const storeTodayExpr = `(CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}')::date`;

    if (filters.cashierId) {
      clauses.push('s.cashier_id = ?');
      params.push(filters.cashierId);
    }

    if (filters.paymentMethod && filters.paymentMethod !== 'all') {
      clauses.push('(LOWER(COALESCE(s.payment_channel_name, s.payment_method)) = LOWER(?) OR LOWER(s.payment_method) = LOWER(?))');
      params.push(filters.paymentMethod, filters.paymentMethod);
    }

    if (filters.status && filters.status !== 'all') {
      if (filters.status === 'refunded_or_partial') {
        clauses.push(`s.payment_status IN ('refunded', 'partial_refund')`);
      } else {
        clauses.push('s.payment_status = ?');
        params.push(filters.status);
      }
    }

    if (filters.startDate) {
      clauses.push(`${localDateExpr} >= ?::date`);
      params.push(filters.startDate);
    }

    if (filters.endDate) {
      clauses.push(`${localDateExpr} <= ?::date`);
      params.push(filters.endDate);
    }

    if (!filters.startDate && !filters.endDate && filters.period && filters.period !== 'all') {
      if (filters.period === 'today' || filters.period === 'day') {
        clauses.push(`${localDateExpr} = ${storeTodayExpr}`);
      } else if (filters.period === 'week' || filters.period === '7d') {
        clauses.push(`${localDateExpr} >= (${storeTodayExpr} - INTERVAL '6 days')::date`);
      } else if (filters.period === 'month') {
        clauses.push(
          `to_char(s.created_at AT TIME ZONE '${STORE_TIMEZONE}', 'YYYY-MM') = to_char(CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}', 'YYYY-MM')`
        );
      }
    }

    if (filters.search && filters.search.trim()) {
      clauses.push(`(
        s.receipt_number ILIKE ?
        OR COALESCE(c.full_name, '') ILIKE ?
        OR COALESCE(c.phone, '') ILIKE ?
        OR COALESCE(u.full_name, '') ILIKE ?
        OR COALESCE(s.payment_channel_name, s.payment_method, '') ILIKE ?
        OR COALESCE(s.payment_reference, '') ILIKE ?
      )`);
      const term = `%${filters.search.trim()}%`;
      params.push(term, term, term, term, term, term);
    }

    return { whereSql: clauses.join(' AND '), params };
  }

  private getLineCteSql(whereSql: string): string {
    const { netQtyExpr, netRevenueExpr, netCostExpr, validSaleFilter } = getCanonicalNetLineSql('s', 'si', 'pv', 'p');
    const returnedQtyPerItem = `COALESCE((SELECT SUM(ri.quantity) FROM refund_items ri WHERE ri.sale_item_id = si.id), 0)`;
    const unitCostAtSale = `COALESCE(NULLIF(si.cost_price, 0), pv.purchase_price, p.purchase_price, 0)`;

    return `
      WITH filtered_sales AS (
        SELECT
          s.*,
          CASE WHEN ${validSaleFilter} THEN 1 ELSE 0 END as is_active_sale,
          u.full_name as cashier_name,
          c.full_name as customer_name,
          c.phone as customer_phone
        FROM sales s
        LEFT JOIN profiles u ON s.cashier_id = u.id
        LEFT JOIN customers c ON s.customer_id = c.id
        WHERE ${whereSql}
      ),
      sale_line_metrics AS (
        SELECT
          s.id as sale_id,
          COALESCE(SUM(si.quantity), 0) as original_items_sold,
          COALESCE(SUM(${returnedQtyPerItem}), 0) as refunded_items_qty,
          CASE WHEN s.is_active_sale = 1 THEN COALESCE(SUM(${netQtyExpr}), 0) ELSE 0 END as net_items_sold,
          COALESCE(SUM(ROUND((si.quantity * ${unitCostAtSale})::numeric, 2)), 0)::numeric(14,2) as original_cogs,
          CASE WHEN s.is_active_sale = 1 THEN COALESCE(SUM(${netCostExpr}), 0)::numeric(14,2) ELSE 0::numeric(14,2) END as net_cogs,
          CASE WHEN s.is_active_sale = 1 THEN COALESCE(SUM(${netRevenueExpr}), 0)::numeric(14,2) ELSE 0::numeric(14,2) END as net_revenue
        FROM filtered_sales s
        LEFT JOIN sale_items si ON si.sale_id = s.id
        LEFT JOIN product_variants pv ON si.variant_id = pv.id
        LEFT JOIN products p ON pv.product_id = p.id
        GROUP BY s.id, s.is_active_sale, s.payment_status, s.subtotal, s.discount_amount, s.tax_rate, s.tax_amount, s.total_amount, s.refunded_amount
      ),
      sale_refund_vat AS (
        SELECT
          rf.sale_id,
          COALESCE(SUM(COALESCE(rf.refunded_vat_amount, 0)), 0)::numeric(14,2) as refunded_vat_amount
        FROM refunds rf
        JOIN filtered_sales fs ON rf.sale_id = fs.id
        GROUP BY rf.sale_id
      )
    `;
  }

  public getAll(filters: SalesListFilters) {
    const { whereSql, params } = this.buildWhereClause(filters);
    const cteSql = this.getLineCteSql(whereSql);
    const limit = Math.min(1000, Math.max(1, Number(filters.limit || 200)));

    const sql = `
      ${cteSql}
      SELECT
        fs.*,
        COALESCE(slm.original_items_sold, 0) as original_items_sold,
        COALESCE(slm.refunded_items_qty, 0) as refunded_items_qty,
        COALESCE(slm.net_items_sold, 0) as net_items_sold,
        COALESCE(slm.net_items_sold, 0) as item_count,
        ROUND(GREATEST(0, COALESCE(fs.subtotal, 0) - COALESCE(fs.discount_amount, 0))::numeric, 2) as original_net_revenue,
        COALESCE(slm.net_revenue, 0)::numeric(14,2) as net_revenue,
        ROUND(GREATEST(0, GREATEST(0, COALESCE(fs.subtotal, 0) - COALESCE(fs.discount_amount, 0)) - COALESCE(slm.net_revenue, 0))::numeric, 2) as refunded_net_revenue,
        COALESCE(slm.original_cogs, 0)::numeric(14,2) as original_cogs,
        COALESCE(slm.net_cogs, 0)::numeric(14,2) as net_cogs,
        ROUND(GREATEST(0, COALESCE(slm.original_cogs, 0) - COALESCE(slm.net_cogs, 0))::numeric, 2) as returned_cogs,
        ROUND((COALESCE(slm.net_revenue, 0) - COALESCE(slm.net_cogs, 0))::numeric, 2) as net_profit,
        COALESCE(srv.refunded_vat_amount, 0)::numeric(14,2) as refunded_vat_amount,
        CASE
          WHEN fs.is_active_sale = 0 THEN 0::numeric(14,2)
          ELSE ROUND(GREATEST(0, COALESCE(fs.tax_amount, 0) - COALESCE(srv.refunded_vat_amount, 0))::numeric, 2)
        END as net_vat_amount,
        CASE
          WHEN fs.is_active_sale = 0 THEN 0::numeric(14,2)
          ELSE ROUND(GREATEST(0, COALESCE(fs.total_amount, 0) - COALESCE(fs.refunded_amount, 0))::numeric, 2)
        END as net_total_amount
      FROM filtered_sales fs
      LEFT JOIN sale_line_metrics slm ON slm.sale_id = fs.id
      LEFT JOIN sale_refund_vat srv ON srv.sale_id = fs.id
      ORDER BY fs.created_at DESC
      LIMIT ?
    `;

    const rows = db.prepare(sql).all(...params, limit) as any[];
    return rows.map((r) => ({
      ...r,
      subtotal: roundCurrency(r.subtotal),
      discount_amount: roundCurrency(r.discount_amount),
      tax_amount: roundCurrency(r.tax_amount),
      total_amount: roundCurrency(r.total_amount),
      refunded_amount: roundCurrency(r.refunded_amount),
      original_items_sold: Number(r.original_items_sold || 0),
      refunded_items_qty: Number(r.refunded_items_qty || 0),
      net_items_sold: Number(r.net_items_sold || 0),
      item_count: Number(r.net_items_sold || 0),
      original_net_revenue: roundCurrency(r.original_net_revenue),
      net_revenue: roundCurrency(r.net_revenue),
      refunded_net_revenue: roundCurrency(r.refunded_net_revenue),
      original_cogs: roundCurrency(r.original_cogs),
      net_cogs: roundCurrency(r.net_cogs),
      returned_cogs: roundCurrency(r.returned_cogs),
      net_profit: roundCurrency(r.net_profit),
      refunded_vat_amount: roundCurrency(r.refunded_vat_amount),
      net_vat_amount: roundCurrency(r.net_vat_amount),
      net_total_amount: roundCurrency(r.net_total_amount)
    }));
  }

  public getFilteredSummary(filters: SalesListFilters) {
    const { whereSql, params } = this.buildWhereClause(filters);
    const cteSql = this.getLineCteSql(whereSql);

    const sql = `
      ${cteSql}
      SELECT
        COUNT(CASE WHEN fs.is_active_sale = 1 THEN 1 END) as total_sales,
        COUNT(*) as total_records,
        COUNT(CASE WHEN fs.is_active_sale = 0 THEN 1 END) as refunded_sales,
        COALESCE(SUM(CASE WHEN fs.is_active_sale = 1 THEN COALESCE(slm.net_revenue, 0) ELSE 0 END), 0)::numeric(14,2) as revenue,
        COALESCE(SUM(CASE WHEN fs.is_active_sale = 1 THEN COALESCE(slm.net_items_sold, 0) ELSE 0 END), 0) as items_sold,
        COALESCE(SUM(CASE WHEN fs.is_active_sale = 1 THEN COALESCE(slm.net_cogs, 0) ELSE 0 END), 0)::numeric(14,2) as total_cogs
      FROM filtered_sales fs
      LEFT JOIN sale_line_metrics slm ON slm.sale_id = fs.id
    `;

    const row = db.prepare(sql).get(...params) as any;
    const totalSales = Number(row?.total_sales || 0);
    const totalRecords = Number(row?.total_records || 0);
    const refundedSales = Number(row?.refunded_sales || 0);
    const revenue = roundCurrency(row?.revenue);
    const itemsSold = Number(row?.items_sold || 0);
    const avgTransaction = totalSales > 0 ? roundCurrency(revenue / totalSales) : 0;

    return {
      total_sales: totalSales,
      total_records: totalRecords,
      refunded_sales: refundedSales,
      revenue,
      items_sold: itemsSold,
      avg_transaction: avgTransaction
    };
  }

  public getById(id: string) {
    const sale = db.prepare(`
      SELECT s.*, u.full_name as cashier_name, c.full_name as customer_name, c.phone as customer_phone, c.email as customer_email
      FROM sales s
      LEFT JOIN profiles u ON s.cashier_id = u.id
      LEFT JOIN customers c ON s.customer_id = c.id
      WHERE s.id = ?
    `).get(id) as any;

    if (!sale) return null;

    const { netQtyExpr, netRevenueExpr, netCostExpr, validSaleFilter } = getCanonicalNetLineSql('s', 'si', 'pv', 'p');
    const items = db.prepare(`
      SELECT
        si.*,
        pv.sku,
        pv.size,
        pv.color,
        p.image_url,
        COALESCE(NULLIF(si.cost_price, 0), pv.purchase_price, p.purchase_price, 0)::numeric(14,2) as unit_cost_at_sale,
        COALESCE((SELECT SUM(ri.quantity) FROM refund_items ri WHERE ri.sale_item_id = si.id), 0) as refunded_quantity,
        GREATEST(0, si.quantity - COALESCE((SELECT SUM(ri.quantity) FROM refund_items ri WHERE ri.sale_item_id = si.id), 0)) as remaining_quantity,
        CASE WHEN ${validSaleFilter} THEN ${netQtyExpr} ELSE 0 END as net_quantity,
        CASE WHEN ${validSaleFilter} THEN ${netRevenueExpr} ELSE 0::numeric(14,2) END as net_revenue,
        CASE WHEN ${validSaleFilter} THEN ${netCostExpr} ELSE 0::numeric(14,2) END as net_cogs
      FROM sale_items si
      JOIN sales s ON si.sale_id = s.id
      JOIN product_variants pv ON si.variant_id = pv.id
      JOIN products p ON pv.product_id = p.id
      WHERE si.sale_id = ?
    `).all(id) as any[];

    const normalizedItems = items.map((it) => {
      const unitCostAtSale = roundCurrency(it.unit_cost_at_sale);
      const netRevenue = roundCurrency(it.net_revenue);
      const netCogs = roundCurrency(it.net_cogs);
      return {
        ...it,
        quantity: Number(it.quantity || 0),
        unit_price: roundCurrency(it.unit_price),
        cost_price: unitCostAtSale,
        unit_cost_at_sale: unitCostAtSale,
        total: roundCurrency(it.total),
        refunded_quantity: Number(it.refunded_quantity || 0),
        remaining_quantity: Number(it.remaining_quantity || 0),
        net_quantity: Number(it.net_quantity || 0),
        net_revenue: netRevenue,
        net_cogs: netCogs,
        net_profit: roundCurrency(netRevenue - netCogs)
      };
    });

    const payments = db.prepare('SELECT * FROM payments WHERE sale_id = ?').all(id);
    const refunds = db.prepare(`
      SELECT r.*, u1.full_name as authorized_by_name, u2.full_name as cashier_name
      FROM refunds r
      LEFT JOIN profiles u1 ON r.authorized_by_id = u1.id
      LEFT JOIN profiles u2 ON r.cashier_id = u2.id
      WHERE r.sale_id = ?
      ORDER BY r.created_at DESC
    `).all(id) as any[];

    const originalItemsSold = normalizedItems.reduce((sum, it) => sum + it.quantity, 0);
    const refundedItemsQty = normalizedItems.reduce((sum, it) => sum + it.refunded_quantity, 0);
    const netRemainingFromItems = normalizedItems.reduce((sum, it) => sum + it.net_quantity, 0);
    const isFullyRefunded =
      sale.payment_status === 'refunded' ||
      sale.payment_status === 'cancelled' ||
      sale.payment_status === 'voided' ||
      (Number(sale.total_amount || 0) > 0 && Number(sale.refunded_amount || 0) >= Number(sale.total_amount) - 0.01) ||
      (originalItemsSold > 0 && netRemainingFromItems <= 0);
    const netItemsSold = isFullyRefunded ? 0 : netRemainingFromItems;
    const originalNetRevenue = roundCurrency(Math.max(0, Number(sale.subtotal || 0) - Number(sale.discount_amount || 0)));
    const netRevenue = isFullyRefunded ? 0 : roundCurrency(normalizedItems.reduce((sum, it) => sum + it.net_revenue, 0));
    const originalCogs = roundCurrency(normalizedItems.reduce((sum, it) => sum + it.quantity * it.unit_cost_at_sale, 0));
    const netCogs = isFullyRefunded ? 0 : roundCurrency(normalizedItems.reduce((sum, it) => sum + it.net_cogs, 0));
    const netProfit = roundCurrency(netRevenue - netCogs);
    const refundedNetRevenue = roundCurrency(Math.max(0, originalNetRevenue - netRevenue));
    const returnedCogs = roundCurrency(Math.max(0, originalCogs - netCogs));
    const refundedVatTotal = roundCurrency(refunds.reduce((sum, r) => sum + Number(r.refunded_vat_amount || 0), 0));
    const netVatAmount = isFullyRefunded ? 0 : roundCurrency(Math.max(0, Number(sale.tax_amount || 0) - refundedVatTotal));

    const enrichedSale = {
      ...sale,
      subtotal: roundCurrency(sale.subtotal),
      discount_amount: roundCurrency(sale.discount_amount),
      tax_amount: roundCurrency(sale.tax_amount),
      total_amount: roundCurrency(sale.total_amount),
      refunded_amount: roundCurrency(sale.refunded_amount),
      original_items_sold: originalItemsSold,
      refunded_items_qty: isFullyRefunded ? originalItemsSold : refundedItemsQty,
      net_items_sold: netItemsSold,
      original_net_revenue: originalNetRevenue,
      refunded_net_revenue: refundedNetRevenue,
      net_revenue: netRevenue,
      original_cogs: originalCogs,
      returned_cogs: returnedCogs,
      net_cogs: netCogs,
      net_profit: netProfit,
      refunded_vat_amount: isFullyRefunded ? roundCurrency(sale.tax_amount) : refundedVatTotal,
      net_vat_amount: netVatAmount
    };

    return { sale: enrichedSale, items: normalizedItems, payments, refunds };
  }

  public executeTransaction<T>(fn: () => T): T {
    const tx = db.transaction(fn);
    return tx();
  }
}

export const salesRepository = new SalesRepository();

