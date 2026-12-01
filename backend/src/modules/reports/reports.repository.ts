import { db } from '../../database/connection.js';
import {
  STORE_TIMEZONE,
  roundCurrency,
  computeMarginPercent,
  getInclusivePeriodDays,
  formatHourLabel12h,
  getCanonicalNetLineSql,
  classifyProductTurnover
} from './reports.helpers.js';

export interface DateFilterClause {
  sql: string;
  params: string[];
}

export class ReportsRepository {
  public buildDateClause(period: string, startDate?: string, endDate?: string, tableAlias = 's'): DateFilterClause {
    const localDateExpr = `(${tableAlias}.created_at AT TIME ZONE '${STORE_TIMEZONE}')::date`;
    const storeTodayExpr = `(CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}')::date`;

    if (startDate && endDate) {
      return {
        sql: `${localDateExpr} >= ?::date AND ${localDateExpr} <= ?::date`,
        params: [startDate, endDate]
      };
    }
    if (startDate && !endDate) {
      return {
        sql: `${localDateExpr} >= ?::date`,
        params: [startDate]
      };
    }
    if (!startDate && endDate) {
      return {
        sql: `${localDateExpr} <= ?::date`,
        params: [endDate]
      };
    }
    if (period === 'day' || period === 'today') {
      return { sql: `${localDateExpr} = ${storeTodayExpr}`, params: [] };
    }
    if (period === 'yesterday') {
      return {
        sql: `${localDateExpr} = (${storeTodayExpr} - INTERVAL '1 day')::date`,
        params: []
      };
    }
    if (period === 'week' || period === '7d') {
      return { sql: `${localDateExpr} >= (${storeTodayExpr} - INTERVAL '6 days')::date`, params: [] };
    }
    if (period === 'month') {
      return {
        sql: `to_char(${tableAlias}.created_at AT TIME ZONE '${STORE_TIMEZONE}', 'YYYY-MM') = to_char(CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}', 'YYYY-MM')`,
        params: []
      };
    }
    // 30 inclusive days: today + previous 29 days
    return { sql: `${localDateExpr} >= (${storeTodayExpr} - INTERVAL '29 days')::date`, params: [] };
  }

  public buildExpenseDateClause(period: string, startDate?: string, endDate?: string, tableAlias = 'e'): DateFilterClause {
    const storeTodayExpr = `(CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}')::date`;

    if (startDate && endDate) {
      return {
        sql: `${tableAlias}.expense_date >= ?::date AND ${tableAlias}.expense_date <= ?::date`,
        params: [startDate, endDate]
      };
    }
    if (startDate && !endDate) {
      return {
        sql: `${tableAlias}.expense_date >= ?::date`,
        params: [startDate]
      };
    }
    if (!startDate && endDate) {
      return {
        sql: `${tableAlias}.expense_date <= ?::date`,
        params: [endDate]
      };
    }
    if (period === 'day' || period === 'today') {
      return { sql: `${tableAlias}.expense_date = ${storeTodayExpr}`, params: [] };
    }
    if (period === 'yesterday') {
      return { sql: `${tableAlias}.expense_date = (${storeTodayExpr} - INTERVAL '1 day')::date`, params: [] };
    }
    if (period === 'week' || period === '7d') {
      return { sql: `${tableAlias}.expense_date >= (${storeTodayExpr} - INTERVAL '6 days')::date`, params: [] };
    }
    if (period === 'month') {
      return {
        sql: `to_char(${tableAlias}.expense_date, 'YYYY-MM') = to_char(CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}', 'YYYY-MM')`,
        params: []
      };
    }
    // 30 inclusive days
    return { sql: `${tableAlias}.expense_date >= (${storeTodayExpr} - INTERVAL '29 days')::date`, params: [] };
  }

  // ==========================================
  // TAB 1: SALES REPORT AGGREGATIONS
  // ==========================================
  public getSalesReportData(
    dateClause: DateFilterClause,
    groupBy: 'day' | 'week' | 'month' = 'day',
    period = '30d',
    startDate?: string,
    endDate?: string
  ) {
    const { netQtyExpr, netRevenueExpr, netCostExpr, validSaleFilter } = getCanonicalNetLineSql('s', 'si', 'pv', 'p');
    const localTsExpr = `(s.created_at AT TIME ZONE '${STORE_TIMEZONE}')`;

    // 1. KPI Totals (VAT-exclusive net sales revenue, net COGS, and canonical active sale count)
    const kpiSql = `
      SELECT
        COALESCE(SUM(${netRevenueExpr}), 0)::numeric(14,2) as total_revenue,
        COALESCE(SUM(${netCostExpr}), 0)::numeric(14,2) as total_cogs,
        COUNT(DISTINCT s.id) as total_transactions,
        COALESCE(SUM(${netQtyExpr}), 0) as total_units_sold
      FROM sales s
      LEFT JOIN sale_items si ON si.sale_id = s.id
      LEFT JOIN product_variants pv ON si.variant_id = pv.id
      LEFT JOIN products p ON pv.product_id = p.id
      WHERE ${dateClause.sql}
        AND ${validSaleFilter}
    `;
    const kpiRow = db.prepare(kpiSql).get(...dateClause.params) as any;

    const totalRevenue = roundCurrency(kpiRow?.total_revenue);
    const totalCogs = roundCurrency(kpiRow?.total_cogs);
    const totalGrossProfit = roundCurrency(totalRevenue - totalCogs);
    const inclusiveDays = getInclusivePeriodDays(period, startDate, endDate);
    const avgDailySales = roundCurrency(totalRevenue / inclusiveDays);
    const totalTransactions = Number(kpiRow?.total_transactions || 0);
    const totalUnitsSold = Number(kpiRow?.total_units_sold || 0);

    // 2. Grouped Time-Series Bars & Table (in store local timezone Africa/Addis_Ababa)
    let dateGroupExpr = `to_char(${localTsExpr}, 'YYYY-MM-DD')`;
    let labelFormatExpr = `to_char(${localTsExpr}, 'Mon DD')`;
    if (groupBy === 'week') {
      dateGroupExpr = `to_char(date_trunc('week', ${localTsExpr}), 'YYYY-MM-DD')`;
      labelFormatExpr = `'W' || to_char(${localTsExpr}, 'IW · Mon DD')`;
    } else if (groupBy === 'month') {
      dateGroupExpr = `to_char(${localTsExpr}, 'YYYY-MM')`;
      labelFormatExpr = `to_char(${localTsExpr}, 'Mon YYYY')`;
    }

    const seriesSql = `
      SELECT
        ${dateGroupExpr} as date_key,
        MIN(${labelFormatExpr}) as label,
        COUNT(DISTINCT s.id) as sales_count,
        COALESCE(SUM(${netRevenueExpr}), 0)::numeric(14,2) as revenue,
        COALESCE(SUM(${netCostExpr}), 0)::numeric(14,2) as cost
      FROM sales s
      LEFT JOIN sale_items si ON si.sale_id = s.id
      LEFT JOIN product_variants pv ON si.variant_id = pv.id
      LEFT JOIN products p ON pv.product_id = p.id
      WHERE ${dateClause.sql}
        AND ${validSaleFilter}
      GROUP BY ${dateGroupExpr}
      ORDER BY ${dateGroupExpr} ASC
    `;
    const seriesRows = db.prepare(seriesSql).all(...dateClause.params) as any[];

    const seriesData = seriesRows.map((r) => {
      const rev = roundCurrency(r.revenue);
      const c = roundCurrency(r.cost);
      const gp = roundCurrency(rev - c);
      const margin = computeMarginPercent(gp, rev);
      return {
        date: r.date_key,
        label: r.label || r.date_key,
        sales_count: Number(r.sales_count || 0),
        revenue: rev,
        cost: c,
        gross_profit: gp,
        margin_percent: margin
      };
    });

    const groupedBars = [...seriesData];
    const breakdownTable = [...seriesData].reverse();

    // 3. Insights Metrics
    const avgSale = totalTransactions > 0 ? roundCurrency(totalRevenue / totalTransactions) : 0;
    const itemsPerSale = totalTransactions > 0 ? Math.round((totalUnitsSold / totalTransactions) * 10) / 10 : 0;

    // Active catalog product count & product-level sales concentration (all sold products, no truncation)
    const productProfitsSql = `
      SELECT
        p.id as product_id,
        p.status as product_status,
        COALESCE(p.name, si.product_name) as name,
        COALESCE(SUM(${netQtyExpr}), 0) as units,
        COALESCE(SUM(${netRevenueExpr}), 0)::numeric(14,2) as revenue,
        COALESCE(SUM(${netCostExpr}), 0)::numeric(14,2) as cost
      FROM sale_items si
      JOIN sales s ON si.sale_id = s.id
      LEFT JOIN product_variants pv ON si.variant_id = pv.id
      LEFT JOIN products p ON pv.product_id = p.id
      WHERE ${dateClause.sql}
        AND ${validSaleFilter}
      GROUP BY p.id, p.status, COALESCE(p.name, si.product_name)
      ORDER BY (COALESCE(SUM(${netRevenueExpr}), 0) - COALESCE(SUM(${netCostExpr}), 0)) DESC, revenue DESC
    `;
    const productProfits = db.prepare(productProfitsSql).all(...dateClause.params) as any[];

    const totalCatalogCountRow = db.prepare("SELECT COUNT(*) as count FROM products WHERE status = 'active'").get() as any;
    const totalCatalogCount = Number(totalCatalogCountRow?.count || 0);

    const activeSoldProductIds = new Set(
      productProfits
        .filter(prod => prod.product_id && prod.product_status === 'active' && Number(prod.units || 0) > 0)
        .map(prod => prod.product_id)
    );
    const distinctSoldProducts = activeSoldProductIds.size;
    const unsoldProducts = Math.max(0, totalCatalogCount - distinctSoldProducts);

    // Money in stock nothing sold: cost of active products that made 0 sales in this period
    const unsoldStockSql = `
      SELECT COALESCE(SUM(i.quantity * COALESCE(pv.purchase_price, p.purchase_price, 0)), 0)::numeric(14,2) as unsold_cost
      FROM inventory i
      JOIN product_variants pv ON i.variant_id = pv.id
      JOIN products p ON pv.product_id = p.id
      WHERE p.status = 'active'
        AND p.id NOT IN (
          SELECT DISTINCT pv2.product_id
          FROM sale_items si
          JOIN sales s ON si.sale_id = s.id
          JOIN product_variants pv2 ON si.variant_id = pv2.id
          WHERE ${dateClause.sql}
            AND ${validSaleFilter}
        )
    `;
    const unsoldRow = db.prepare(unsoldStockSql).get(...dateClause.params) as any;
    const moneyInStockNothingSold = roundCurrency(unsoldRow?.unsold_cost);

    // At risk of expiring / dead stock (within 90 days or already expired)
    const deadStockSql = `
      SELECT COALESCE(SUM(i.quantity * COALESCE(pv.purchase_price, p.purchase_price, 0)), 0)::numeric(14,2) as dead_cost
      FROM inventory i
      JOIN product_variants pv ON i.variant_id = pv.id
      JOIN products p ON pv.product_id = p.id
      WHERE p.status = 'active'
        AND (
          (i.expiry_date IS NOT NULL AND i.expiry_date <= ((CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}')::date + INTERVAL '90 days')::date)
          OR (pv.expiry_date IS NOT NULL AND pv.expiry_date <= ((CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}')::date + INTERVAL '90 days')::date)
        )
    `;
    const deadRow = db.prepare(deadStockSql).get() as any;
    const atRiskDeadStock = roundCurrency(deadRow?.dead_cost);

    // Pareto 80% concentration across all distinct sold products
    const activePositiveProfits = productProfits
      .filter(p => p.product_status === 'active' || !p.product_id)
      .map(p => ({
        ...p,
        gross_profit: roundCurrency(Number(p.revenue || 0) - Number(p.cost || 0))
      }))
      .sort((a, b) => b.gross_profit - a.gross_profit);

    const totalPositiveProfit = activePositiveProfits.reduce((sum, p) => sum + Math.max(0, p.gross_profit), 0);
    let runningProfit = 0;
    let paretoCount = 0;
    const targetProfit80 = totalPositiveProfit * 0.8;

    if (totalPositiveProfit > 0) {
      for (const prod of activePositiveProfits) {
        if (prod.gross_profit <= 0) continue;
        runningProfit += prod.gross_profit;
        paretoCount++;
        if (runningProfit >= targetProfit80) break;
      }
    }

    const catalogDenominator = Math.max(1, totalCatalogCount);
    const paretoPercent = totalCatalogCount > 0 ? Math.round((paretoCount / catalogDenominator) * 100) : 0;
    const paretoInsight = `${paretoCount} of your ${totalCatalogCount} products — ${paretoPercent}% of the catalogue — earn 80% of your profit (${distinctSoldProducts} sold, ${unsoldProducts} unsold)`;

    // Peak hour & Day of week in Africa/Addis_Ababa
    const busiestHourSql = `
      SELECT
        EXTRACT(HOUR FROM ${localTsExpr})::int as hour_24,
        COUNT(DISTINCT s.id) as count
      FROM sales s
      WHERE ${dateClause.sql}
        AND ${validSaleFilter}
      GROUP BY 1
      ORDER BY count DESC, hour_24 ASC
      LIMIT 1
    `;
    const busiestHourRow = db.prepare(busiestHourSql).get(...dateClause.params) as any;

    const busiestDaySql = `
      SELECT
        TRIM(to_char(${localTsExpr}, 'Day')) as day_label,
        COUNT(DISTINCT s.id) as count
      FROM sales s
      WHERE ${dateClause.sql}
        AND ${validSaleFilter}
      GROUP BY 1
      ORDER BY count DESC
      LIMIT 1
    `;
    const busiestDayRow = db.prepare(busiestDaySql).get(...dateClause.params) as any;

    const busiestInsight = busiestHourRow && busiestDayRow
      ? `Busiest around ${formatHourLabel12h(Number(busiestHourRow.hour_24))}, and ${busiestDayRow.day_label} is the busiest day.`
      : 'No sales recorded in this period.';

    // 5. EARNING YOU THE MOST Table
    const topEarners = productProfits.slice(0, 15).map((p) => {
      const rev = roundCurrency(p.revenue);
      const cost = roundCurrency(p.cost);
      return {
        product_name: p.name || 'Boutique Item',
        units_sold: Number(p.units || 0),
        revenue: rev,
        gross_profit: roundCurrency(rev - cost)
      };
    });

    // 6. When people come in Hourly Bar Chart — ALL 24 hours (12 AM – 11 PM) in Africa/Addis_Ababa
    const hourlyDistributionSql = `
      SELECT
        EXTRACT(HOUR FROM ${localTsExpr})::int as hour_24,
        COUNT(DISTINCT s.id) as sales_count,
        COALESCE(SUM(${netRevenueExpr}), 0)::numeric(14,2) as revenue
      FROM sales s
      LEFT JOIN sale_items si ON si.sale_id = s.id
      LEFT JOIN product_variants pv ON si.variant_id = pv.id
      LEFT JOIN products p ON pv.product_id = p.id
      WHERE ${dateClause.sql}
        AND ${validSaleFilter}
      GROUP BY 1
    `;
    const hourlyRows = db.prepare(hourlyDistributionSql).all(...dateClause.params) as any[];
    const hourMap = new Map<number, { sales_count: number; revenue: number }>();
    hourlyRows.forEach((r) => {
      hourMap.set(Number(r.hour_24), {
        sales_count: Number(r.sales_count || 0),
        revenue: roundCurrency(r.revenue)
      });
    });

    const hourlyDistribution = Array.from({ length: 24 }, (_, h) => {
      const val = hourMap.get(h) || { sales_count: 0, revenue: 0 };
      return {
        hour: formatHourLabel12h(h),
        hour_24: h,
        sales_count: val.sales_count,
        revenue: val.revenue
      };
    });

    return {
      kpis: {
        total_revenue: totalRevenue,
        total_gross_profit: totalGrossProfit,
        avg_daily_sales: avgDailySales,
        inclusive_days: inclusiveDays,
        total_sales: totalTransactions,
        total_units_sold: totalUnitsSold
      },
      grouped_bars: groupedBars,
      breakdown_table: breakdownTable,
      insights: {
        average_sale: avgSale,
        items_per_sale: itemsPerSale,
        money_in_stock_nothing_sold: moneyInStockNothingSold,
        at_risk_dead_stock: atRiskDeadStock,
        distinct_sold_products: distinctSoldProducts,
        unsold_products: unsoldProducts,
        total_catalog_products: totalCatalogCount,
        pareto_insight: paretoInsight,
        busiest_insight: busiestInsight,
        top_earners: topEarners,
        hourly_distribution: hourlyDistribution
      }
    };
  }

  // ==========================================
  // SHARED WASTAGE WRITTEN-OFF HELPER
  // ==========================================
  public getWastageWrittenOffSummary(movDateClause?: DateFilterClause) {
    const dateFilterSql = movDateClause ? `AND ${movDateClause.sql}` : '';
    const dateParams = movDateClause ? movDateClause.params : [];

    const writtenOffSql = `
      SELECT
        COALESCE(SUM(ABS(im.quantity_changed) * COALESCE(NULLIF(pv.purchase_price, 0), p.purchase_price, 0)), 0)::numeric(14,2) as written_off_cost
      FROM inventory_movements im
      JOIN product_variants pv ON im.variant_id = pv.id
      JOIN products p ON pv.product_id = p.id
      WHERE im.quantity_changed < 0
        ${dateFilterSql}
        AND (
          im.movement_type IN ('adjustment', 'damage', 'expired')
          OR im.reason ILIKE '%Expired%'
          OR im.reason ILIKE '%Damaged%'
          OR im.reason ILIKE '%Waste%'
        )
    `;
    const writtenOffRow = db.prepare(writtenOffSql).get(...dateParams) as any;
    const writtenOff = roundCurrency(writtenOffRow?.written_off_cost);

    const breakdownSql = `
      SELECT
        CASE
          WHEN im.reason ILIKE '%Expired%' THEN 'Expired'
          WHEN im.reason ILIKE '%Damag%' THEN 'Damaged'
          WHEN im.reason ILIKE '%Lost%' THEN 'Lost / Stolen'
          ELSE 'Count Correction'
        END as reason_label,
        COALESCE(SUM(ABS(im.quantity_changed)), 0) as units,
        COALESCE(SUM(ABS(im.quantity_changed) * COALESCE(NULLIF(pv.purchase_price, 0), p.purchase_price, 0)), 0)::numeric(14,2) as cost
      FROM inventory_movements im
      JOIN product_variants pv ON im.variant_id = pv.id
      JOIN products p ON pv.product_id = p.id
      WHERE im.quantity_changed < 0
        ${dateFilterSql}
        AND (
          im.movement_type IN ('adjustment', 'damage', 'expired')
          OR im.reason ILIKE '%Expired%'
          OR im.reason ILIKE '%Damaged%'
          OR im.reason ILIKE '%Waste%'
        )
      GROUP BY 1
      ORDER BY cost DESC
    `;
    const breakdownRows = db.prepare(breakdownSql).all(...dateParams) as any[];
    const breakdown = breakdownRows.map((r) => ({
      reason: r.reason_label,
      units: Number(r.units || 0),
      cost: roundCurrency(r.cost)
    }));

    return { writtenOff, breakdown };
  }

  // ==========================================
  // TAB 2: P&L REPORT AGGREGATIONS
  // ==========================================
  public getPnlReportData(dateClause: DateFilterClause, period: string, startDate?: string, endDate?: string) {
    const { netQtyExpr, netRevenueExpr, netCostExpr, validSaleFilter } = getCanonicalNetLineSql('s', 'si', 'pv', 'p');

    // 1. Profit by Product (ALL sold products — exact canonical source for statement.revenue & statement.cogs)
    const profitByProductSql = `
      SELECT
        COALESCE(p.name, si.product_name) as product_name,
        COALESCE(SUM(${netQtyExpr}), 0) as qty_sold,
        COALESCE(SUM(${netRevenueExpr}), 0)::numeric(14,2) as revenue,
        COALESCE(SUM(${netCostExpr}), 0)::numeric(14,2) as cost
      FROM sale_items si
      JOIN sales s ON si.sale_id = s.id
      LEFT JOIN product_variants pv ON si.variant_id = pv.id
      LEFT JOIN products p ON pv.product_id = p.id
      WHERE ${dateClause.sql}
        AND ${validSaleFilter}
      GROUP BY p.id, COALESCE(p.name, si.product_name)
      ORDER BY (COALESCE(SUM(${netRevenueExpr}), 0) - COALESCE(SUM(${netCostExpr}), 0)) DESC, revenue DESC
    `;
    const pbpRows = db.prepare(profitByProductSql).all(...dateClause.params) as any[];

    const profitByProduct = pbpRows.map((r) => {
      const rev = roundCurrency(r.revenue);
      const c = roundCurrency(r.cost);
      const gp = roundCurrency(rev - c);
      const margin = computeMarginPercent(gp, rev);
      return {
        product_name: r.product_name || 'Boutique Product',
        qty_sold: Number(r.qty_sold || 0),
        revenue: rev,
        cost: c,
        gross_profit: gp,
        margin_percent: margin
      };
    });

    const salesCountSql = `
      SELECT COUNT(DISTINCT s.id) as sales_count
      FROM sales s
      WHERE ${dateClause.sql}
        AND ${validSaleFilter}
    `;
    const countRow = db.prepare(salesCountSql).get(...dateClause.params) as any;
    const salesCount = Number(countRow?.sales_count || 0);

    // Derive top statement totals directly from canonical product lines so top summary & table ALWAYS reconcile to the cent
    const revenue = roundCurrency(profitByProduct.reduce((sum, r) => sum + r.revenue, 0));
    const cogs = roundCurrency(profitByProduct.reduce((sum, r) => sum + r.cost, 0));
    const grossProfit = roundCurrency(revenue - cogs);
    const grossMarginPercent = computeMarginPercent(grossProfit, revenue);

    // 2. Operating Expenses
    const expClause = this.buildExpenseDateClause(period, startDate, endDate, 'e');
    const expSql = `
      SELECT
        COALESCE(ec.name, e.title, 'Other') as category,
        COALESCE(SUM(e.amount), 0)::numeric(14,2) as amount
      FROM expenses e
      LEFT JOIN expense_categories ec ON e.category_id = ec.id
      WHERE ${expClause.sql}
      GROUP BY COALESCE(ec.name, e.title, 'Other')
      ORDER BY amount DESC
    `;
    const expRows = db.prepare(expSql).all(...expClause.params) as any[];

    let totalOperatingExpenses = 0;
    const expenseBreakdown = expRows.map((r) => {
      const amt = roundCurrency(r.amount);
      totalOperatingExpenses = roundCurrency(totalOperatingExpenses + amt);
      return {
        category: r.category,
        amount: amt
      };
    });

    // 3. Wastage Written Off (matching the exact selected period)
    const movClause = this.buildDateClause(period, startDate, endDate, 'im');
    const { writtenOff: wastageWrittenOff } = this.getWastageWrittenOffSummary(movClause);

    // 4. Net Profit & Margin
    const netProfit = roundCurrency(grossProfit - totalOperatingExpenses - wastageWrittenOff);
    const netMarginPercent = computeMarginPercent(netProfit, revenue);

    return {
      statement: {
        revenue,
        sales_count: salesCount,
        cogs,
        gross_profit: grossProfit,
        gross_margin_percent: grossMarginPercent,
        operating_expenses: totalOperatingExpenses,
        wastage_written_off: wastageWrittenOff,
        net_profit: netProfit,
        net_margin_percent: netMarginPercent
      },
      where_expenses_went: expenseBreakdown,
      profit_by_product: profitByProduct
    };
  }

  // ==========================================
  // TAB 3: STOCK VALUE REPORT
  // ==========================================
  public getStockValueReportData() {
    const storeTodayExpr = `(CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}')::date`;

    // 1. Sellable Active Stock
    const stockSql = `
      SELECT
        COALESCE(SUM(i.quantity * COALESCE(pv.purchase_price, p.purchase_price, 0)), 0)::numeric(14,2) as cost_of_stock,
        COALESCE(SUM(i.quantity * COALESCE(pv.selling_price, p.selling_price, 0)), 0)::numeric(14,2) as retail_value,
        COALESCE(SUM(i.quantity), 0) as total_units,
        COUNT(DISTINCT p.id) as total_products
      FROM inventory i
      JOIN product_variants pv ON i.variant_id = pv.id
      JOIN products p ON pv.product_id = p.id
      WHERE p.status = 'active'
        AND (i.expiry_date IS NULL OR i.expiry_date > ${storeTodayExpr})
        AND (pv.expiry_date IS NULL OR pv.expiry_date > ${storeTodayExpr})
    `;
    const stockRow = db.prepare(stockSql).get() as any;

    const costOfStock = roundCurrency(stockRow?.cost_of_stock);
    const retailValue = roundCurrency(stockRow?.retail_value);
    const totalUnits = Number(stockRow?.total_units || 0);
    const totalProducts = Number(stockRow?.total_products || 0);

    const markupAmount = roundCurrency(retailValue - costOfStock);
    const markupPercent = costOfStock > 0 ? Math.round((markupAmount / costOfStock) * 1000) / 10 : 0;

    // 2. Dead / Expired stock still on shelf
    const expiredShelfSql = `
      SELECT
        COALESCE(SUM(i.quantity * COALESCE(pv.purchase_price, p.purchase_price, 0)), 0)::numeric(14,2) as expired_cost,
        COALESCE(SUM(i.quantity), 0) as expired_units
      FROM inventory i
      JOIN product_variants pv ON i.variant_id = pv.id
      JOIN products p ON pv.product_id = p.id
      WHERE (i.expiry_date IS NOT NULL AND i.expiry_date <= ${storeTodayExpr})
         OR (pv.expiry_date IS NOT NULL AND pv.expiry_date <= ${storeTodayExpr})
    `;
    const expRow = db.prepare(expiredShelfSql).get() as any;
    const deadStockValue = roundCurrency(expRow?.expired_cost);
    const deadStockUnits = Number(expRow?.expired_units || 0);

    return {
      cost_of_stock_on_hand: costOfStock,
      value_at_retail: retailValue,
      markup_if_all_sells: markupAmount,
      markup_on_cost_percent: markupPercent,
      total_units: totalUnits,
      total_products: totalProducts,
      dead_stock_value: deadStockValue,
      dead_stock_units: deadStockUnits
    };
  }

  // ==========================================
  // TAB 4: CHANNELS REPORT (Gross Collections = Net Revenue + VAT Collected)
  // ==========================================
  public getChannelsReportData(dateClause: DateFilterClause) {
    const { validSaleFilter } = getCanonicalNetLineSql('s');

    const sql = `
      SELECT
        COALESCE(pc.id, s.payment_channel_id, LOWER(COALESCE(s.payment_method, 'other'))) as channel_key,
        COALESCE(pc.name, s.payment_channel_name, s.payment_method, 'Other') as channel_name,
        COALESCE(pc.kind, 'other') as channel_kind,
        COUNT(s.id) as sales_count,
        COALESCE(SUM(GREATEST(0, s.total_amount - COALESCE(s.refunded_amount, 0))), 0)::numeric(14,2) as collected
      FROM sales s
      LEFT JOIN payment_channels pc
        ON s.payment_channel_id = pc.id
        OR (s.payment_channel_id IS NULL AND LOWER(s.payment_method) = LOWER(pc.code))
        OR (s.payment_channel_id IS NULL AND LOWER(s.payment_method) = LOWER(pc.name))
      WHERE ${dateClause.sql}
        AND ${validSaleFilter}
      GROUP BY 1, 2, 3
    `;
    const salesRows = db.prepare(sql).all(...dateClause.params) as any[];

    const activeChannels = db.prepare(`
      SELECT id, code, name, kind, is_default
      FROM payment_channels
      WHERE is_active = 1
      ORDER BY sort_order ASC, name ASC
    `).all() as any[];

    const aggregatedMap = new Map<string, { channel: string; kind: string; count: number; collected: number }>();
    let takenInTotal = 0;

    for (const ch of activeChannels) {
      aggregatedMap.set(ch.id, {
        channel: ch.name,
        kind: ch.kind,
        count: 0,
        collected: 0
      });
    }

    for (const r of salesRows) {
      const col = roundCurrency(r.collected);
      takenInTotal = roundCurrency(takenInTotal + col);
      const existing = aggregatedMap.get(r.channel_key);
      if (existing) {
        existing.count += Number(r.sales_count || 0);
        existing.collected = roundCurrency(existing.collected + col);
      } else {
        aggregatedMap.set(r.channel_key, {
          channel: r.channel_name,
          kind: r.channel_kind,
          count: Number(r.sales_count || 0),
          collected: col
        });
      }
    }

    const channels = Array.from(aggregatedMap.entries()).map(([key, val]) => {
      const share = takenInTotal > 0 ? Math.round((val.collected / takenInTotal) * 1000) / 10 : 0;
      const note =
        val.kind === 'cash_drawer'
          ? 'should be in the drawer'
          : val.kind === 'customer_credit'
          ? 'not collected yet'
          : '';
      return {
        channel: val.channel,
        channel_key: key,
        sales_count: val.count,
        share_percent: share,
        collected: val.collected,
        note
      };
    });

    return {
      taken_in_total: takenInTotal,
      channels
    };
  }

  // ==========================================
  // TAB 5: OWED TO US REPORT (Receivables)
  // ==========================================
  public getOwedToUsReportData() {
    const storeTodayExpr = `(CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}')::date`;
    const sql = `
      SELECT
        id,
        full_name,
        phone,
        email,
        due_date,
        COALESCE(outstanding_balance, 0)::numeric(14,2) as outstanding_balance
      FROM customers
      WHERE outstanding_balance > 0
      ORDER BY
        CASE WHEN due_date IS NOT NULL AND due_date::date < ${storeTodayExpr} THEN 0 ELSE 1 END,
        outstanding_balance DESC
    `;
    const rows = db.prepare(sql).all() as any[];

    let totalOwed = 0;
    const receivables = rows.map((r) => {
      const bal = roundCurrency(r.outstanding_balance);
      totalOwed = roundCurrency(totalOwed + bal);

      let isOverdue = false;
      let daysOverdue = 0;
      if (r.due_date) {
        const dueDateObj = new Date(r.due_date);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (dueDateObj < today) {
          isOverdue = true;
          daysOverdue = Math.floor((today.getTime() - dueDateObj.getTime()) / (1000 * 3600 * 24));
        }
      }

      return {
        customer_id: r.id,
        customer_name: r.full_name,
        phone: r.phone || '',
        email: r.email || '',
        due_date: r.due_date || 'No due date',
        outstanding: bal,
        is_overdue: isOverdue,
        days_overdue: daysOverdue
      };
    });

    return {
      total_owed: totalOwed,
      receivables
    };
  }

  public settleCustomerCredit(customerId: string, amount: number) {
    db.prepare(`
      UPDATE customers
      SET outstanding_balance = GREATEST(0, COALESCE(outstanding_balance, 0) - ?),
          total_spent = COALESCE(total_spent, 0) + ?
      WHERE id = ?
    `).run(amount, amount, customerId);

    return db.prepare('SELECT id, full_name, phone, outstanding_balance FROM customers WHERE id = ?').get(customerId) as any;
  }

  // ==========================================
  // TAB 6: WASTAGE REPORT (Dead Stock & Loss)
  // ==========================================
  public getWastageReportData(atRiskDays = 30, period = '30d', startDate?: string, endDate?: string) {
    const storeTodayExpr = `(CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}')::date`;
    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() + atRiskDays);
    const targetDateStr = targetDate.toISOString().split('T')[0];

    const atRiskSql = `
      SELECT
        COALESCE(SUM(i.quantity * COALESCE(pv.purchase_price, p.purchase_price, 0)), 0)::numeric(14,2) as at_risk_cost,
        COALESCE(SUM(i.quantity * COALESCE(pv.selling_price, p.selling_price, 0)), 0)::numeric(14,2) as at_risk_revenue
      FROM inventory i
      JOIN product_variants pv ON i.variant_id = pv.id
      JOIN products p ON pv.product_id = p.id
      WHERE p.status = 'active'
        AND (
          (i.expiry_date IS NOT NULL AND i.expiry_date > ${storeTodayExpr} AND i.expiry_date <= ?::date)
          OR (pv.expiry_date IS NOT NULL AND pv.expiry_date > ${storeTodayExpr} AND pv.expiry_date <= ?::date)
        )
    `;
    const atRiskRow = db.prepare(atRiskSql).get(targetDateStr, targetDateStr) as any;
    const atRiskCost = roundCurrency(atRiskRow?.at_risk_cost);
    const atRiskRevenue = roundCurrency(atRiskRow?.at_risk_revenue);

    const expiredShelfSql = `
      SELECT
        COALESCE(SUM(i.quantity * COALESCE(pv.purchase_price, p.purchase_price, 0)), 0)::numeric(14,2) as expired_cost,
        COALESCE(SUM(i.quantity), 0) as expired_units
      FROM inventory i
      JOIN product_variants pv ON i.variant_id = pv.id
      JOIN products p ON pv.product_id = p.id
      WHERE (i.expiry_date IS NOT NULL AND i.expiry_date <= ${storeTodayExpr})
         OR (pv.expiry_date IS NOT NULL AND pv.expiry_date <= ${storeTodayExpr})
    `;
    const expRow = db.prepare(expiredShelfSql).get() as any;
    const expiredNotWrittenOff = roundCurrency(expRow?.expired_cost);

    const movClause = this.buildDateClause(period, startDate, endDate, 'im');
    const { writtenOff, breakdown } = this.getWastageWrittenOffSummary(movClause);
    const totalLost = roundCurrency(expiredNotWrittenOff + writtenOff);

    return {
      at_risk_value: atRiskCost,
      at_risk_revenue: atRiskRevenue,
      expired_not_written_off: expiredNotWrittenOff,
      written_off: writtenOff,
      total_lost: totalLost,
      breakdown
    };
  }

  // ==========================================
  // DASHBOARD HELPERS
  // ==========================================
  public getGeneralStats() {
    const totalProducts = db.prepare("SELECT COUNT(*) as count FROM products WHERE status = 'active'").get() as { count: any };
    const totalVariants = db.prepare(`
      SELECT COUNT(*) as count
      FROM product_variants pv
      JOIN products p ON pv.product_id = p.id
      WHERE p.status = 'active'
    `).get() as { count: any };
    const totalStock = db.prepare(`
      SELECT COALESCE(SUM(i.quantity), 0) as total
      FROM inventory i
      JOIN product_variants pv ON i.variant_id = pv.id
      JOIN products p ON pv.product_id = p.id
      WHERE p.status = 'active'
    `).get() as { total: any };

    const lowStock = db.prepare(`
      SELECT COUNT(*) as count FROM (
        SELECT p.id
        FROM products p
        JOIN product_variants pv ON pv.product_id = p.id
        LEFT JOIN inventory i ON i.variant_id = pv.id
        WHERE p.status = 'active'
        GROUP BY p.id, p.min_stock_level
        HAVING COALESCE(SUM(i.quantity), 0) <= COALESCE(p.min_stock_level, 5)
      ) q
    `).get() as { count: any };

    const slowMoving = db.prepare(`
      SELECT COUNT(*) as count FROM (
        SELECT p.id
        FROM products p
        JOIN product_variants pv ON pv.product_id = p.id
        JOIN inventory inv ON inv.variant_id = pv.id
        LEFT JOIN (
          SELECT pv2.product_id, SUM(si.quantity) as sold_qty
          FROM sale_items si
          JOIN sales s ON si.sale_id = s.id
          JOIN product_variants pv2 ON si.variant_id = pv2.id
          WHERE s.created_at >= NOW() - INTERVAL '30 days'
            AND (s.payment_status IS NULL OR s.payment_status NOT IN ('refunded', 'voided', 'cancelled'))
          GROUP BY pv2.product_id
        ) sales_30d ON sales_30d.product_id = p.id
        WHERE p.status = 'active'
        GROUP BY p.id, sales_30d.sold_qty
        HAVING COALESCE(SUM(inv.quantity), 0) > 0
           AND (COALESCE(sales_30d.sold_qty, 0) = 0 OR (sales_30d.sold_qty <= 1 AND COALESCE(SUM(inv.quantity), 0) >= 5))
      ) sub
    `).get() as { count: any };

    const fastMoving = db.prepare(`
      SELECT COUNT(*) as count FROM (
        SELECT p.id
        FROM products p
        JOIN product_variants pv ON pv.product_id = p.id
        JOIN sale_items si ON si.variant_id = pv.id
        JOIN sales s ON si.sale_id = s.id
        WHERE p.status = 'active'
          AND s.created_at >= NOW() - INTERVAL '30 days'
          AND (s.payment_status IS NULL OR s.payment_status NOT IN ('refunded', 'voided', 'cancelled'))
        GROUP BY p.id
        HAVING COALESCE(SUM(si.quantity), 0) >= 3
      ) sub
    `).get() as { count: any };

    const valuation = db.prepare(`
      SELECT
        COALESCE(SUM(i.quantity * COALESCE(pv.selling_price, p.selling_price, 0)), 0)::numeric(14,2) as retail_value,
        COALESCE(SUM(i.quantity * COALESCE(pv.purchase_price, p.purchase_price, 0)), 0)::numeric(14,2) as cost_value
      FROM inventory i
      JOIN product_variants pv ON i.variant_id = pv.id
      JOIN products p ON pv.product_id = p.id
      WHERE p.status = 'active'
    `).get() as { retail_value: any; cost_value: any };

    return {
      totalProducts: Number(totalProducts?.count || 0),
      totalVariants: Number(totalVariants?.count || 0),
      totalStock: Number(totalStock?.total || 0),
      lowStockCount: Number(lowStock?.count || 0),
      slowMovingCount: Number(slowMoving?.count || 0),
      fastMovingCount: Number(fastMoving?.count || 0),
      inventoryRetailValue: roundCurrency(valuation?.retail_value),
      inventoryCostValue: roundCurrency(valuation?.cost_value)
    };
  }

  public getSalesSummary(dateClause: DateFilterClause, cashierId?: string) {
    const { validSaleFilter } = getCanonicalNetLineSql('s');
    let sql = `
      SELECT
        COUNT(CASE WHEN ${validSaleFilter} THEN 1 END) as total_transactions,
        COALESCE(SUM(CASE WHEN ${validSaleFilter} THEN s.total_amount ELSE 0 END), 0)::numeric(14,2) as total_revenue,
        COALESCE(SUM(CASE WHEN ${validSaleFilter} THEN s.subtotal ELSE 0 END), 0)::numeric(14,2) as gross_sales,
        COALESCE(SUM(CASE WHEN ${validSaleFilter} THEN s.discount_amount ELSE 0 END), 0)::numeric(14,2) as total_discounts,
        COALESCE(SUM(CASE WHEN ${validSaleFilter} THEN s.tax_amount ELSE 0 END), 0)::numeric(14,2) as total_tax,
        COALESCE(SUM(CASE WHEN ${validSaleFilter} AND s.payment_status = 'partial_refund' THEN s.refunded_amount ELSE 0 END), 0)::numeric(14,2) as total_refunds
      FROM sales s
      WHERE ${dateClause.sql}
    `;
    const params = [...dateClause.params];

    if (cashierId) {
      sql += ` AND s.cashier_id = ?`;
      params.push(cashierId);
    }

    const row = db.prepare(sql).get(...params) as any;
    return {
      total_transactions: Number(row?.total_transactions || 0),
      total_revenue: roundCurrency(row?.total_revenue),
      gross_sales: roundCurrency(row?.gross_sales),
      total_discounts: roundCurrency(row?.total_discounts),
      total_tax: roundCurrency(row?.total_tax),
      total_refunds: roundCurrency(row?.total_refunds)
    };
  }

  public getCogsSummary(dateClause: DateFilterClause) {
    const { netCostExpr, validSaleFilter } = getCanonicalNetLineSql('s', 'si', 'pv', 'p');
    const sql = `
      SELECT COALESCE(SUM(${netCostExpr}), 0)::numeric(14,2) as total_cogs
      FROM sale_items si
      JOIN sales s ON si.sale_id = s.id
      LEFT JOIN product_variants pv ON si.variant_id = pv.id
      LEFT JOIN products p ON pv.product_id = p.id
      WHERE ${dateClause.sql} AND ${validSaleFilter}
    `;
    const row = db.prepare(sql).get(...dateClause.params) as any;
    return { total_cogs: roundCurrency(row?.total_cogs) };
  }

  public getExpensesSummary(period: string, startDate?: string, endDate?: string) {
    const expClause = this.buildExpenseDateClause(period, startDate, endDate, 'expenses');
    const expSql = `SELECT COALESCE(SUM(amount), 0)::numeric(14,2) as total_expenses FROM expenses WHERE ${expClause.sql}`;
    const row = db.prepare(expSql).get(...expClause.params) as any;
    return { total_expenses: roundCurrency(row?.total_expenses) };
  }

  public getCategoryBreakdown(dateClause: DateFilterClause) {
    const { netRevenueExpr, validSaleFilter } = getCanonicalNetLineSql('s', 'si', 'pv', 'p');
    const sql = `
      SELECT
        COALESCE(c.name, 'Uncategorized') as category_name,
        COUNT(si.id) as items_sold,
        COALESCE(SUM(${netRevenueExpr}), 0)::numeric(14,2) as revenue
      FROM sale_items si
      JOIN sales s ON si.sale_id = s.id
      JOIN product_variants pv ON si.variant_id = pv.id
      JOIN products p ON pv.product_id = p.id
      LEFT JOIN categories c ON p.category_id = c.id
      WHERE ${dateClause.sql} AND ${validSaleFilter}
      GROUP BY c.id, c.name
      ORDER BY revenue DESC
    `;
    const rows = db.prepare(sql).all(...dateClause.params) as any[];
    return rows.map(r => ({
      category_name: r.category_name,
      items_sold: Number(r.items_sold || 0),
      revenue: roundCurrency(r.revenue)
    }));
  }

  public getTopSellingGarments(dateClause: DateFilterClause) {
    const { netQtyExpr, netRevenueExpr, validSaleFilter } = getCanonicalNetLineSql('s', 'si', 'pv', 'p');
    const sql = `
      SELECT
        p.id,
        p.name,
        p.image_url,
        COALESCE(c.name, 'Uncategorized') as category,
        SUM(${netQtyExpr}) as units_sold,
        SUM(${netRevenueExpr})::numeric(14,2) as total_revenue
      FROM sale_items si
      JOIN sales s ON si.sale_id = s.id
      JOIN product_variants pv ON si.variant_id = pv.id
      JOIN products p ON pv.product_id = p.id
      LEFT JOIN categories c ON p.category_id = c.id
      WHERE ${dateClause.sql} AND ${validSaleFilter}
      GROUP BY p.id, p.name, p.image_url, c.name
      ORDER BY units_sold DESC
      LIMIT 6
    `;
    const rows = db.prepare(sql).all(...dateClause.params) as any[];
    return rows.map(r => ({
      id: r.id,
      name: r.name,
      image_url: r.image_url,
      category: r.category,
      units_sold: Number(r.units_sold || 0),
      total_revenue: roundCurrency(r.total_revenue)
    }));
  }

  public getPaymentBreakdown(dateClause: DateFilterClause) {
    const { validSaleFilter } = getCanonicalNetLineSql('s');
    const sql = `
      SELECT COALESCE(s.payment_channel_name, s.payment_method) as payment_method,
             COUNT(*) as count,
             COALESCE(SUM(GREATEST(0, s.total_amount - COALESCE(s.refunded_amount, 0))), 0)::numeric(14,2) as total
      FROM sales s
      WHERE ${dateClause.sql} AND ${validSaleFilter}
      GROUP BY 1
    `;
    const rows = db.prepare(sql).all(...dateClause.params) as any[];
    return rows.map(r => ({
      payment_method: r.payment_method,
      count: Number(r.count || 0),
      total: roundCurrency(r.total)
    }));
  }

  public getStaffSalesBreakdown(dateClause: DateFilterClause) {
    const { validSaleFilter } = getCanonicalNetLineSql('s');
    const sql = `
      SELECT
        u.id,
        u.full_name,
        u.role,
        COUNT(s.id) as total_transactions,
        COALESCE(SUM(GREATEST(0, s.total_amount - COALESCE(s.tax_amount, 0) - COALESCE(s.refunded_amount, 0))), 0)::numeric(14,2) as total_revenue
      FROM profiles u
      LEFT JOIN sales s ON u.id = s.cashier_id AND ${dateClause.sql} AND ${validSaleFilter}
      WHERE u.is_active = 1
      GROUP BY u.id, u.full_name, u.role
      ORDER BY total_revenue DESC
    `;
    const rows = db.prepare(sql).all(...dateClause.params) as any[];
    return rows.map(r => ({
      id: r.id,
      full_name: r.full_name,
      role: r.role,
      total_transactions: Number(r.total_transactions || 0),
      total_revenue: roundCurrency(r.total_revenue)
    }));
  }

  public getSalesOverTime(dateClause: DateFilterClause) {
    const { validSaleFilter } = getCanonicalNetLineSql('s');
    const localDateExpr = `to_char(s.created_at AT TIME ZONE '${STORE_TIMEZONE}', 'YYYY-MM-DD')`;
    const sql = `
      SELECT
        ${localDateExpr} as date,
        COALESCE(SUM(GREATEST(0, s.total_amount - COALESCE(s.tax_amount, 0) - COALESCE(s.refunded_amount, 0))), 0)::numeric(14,2) as revenue,
        COUNT(*) as count
      FROM sales s
      WHERE ${dateClause.sql} AND ${validSaleFilter}
      GROUP BY ${localDateExpr}
      ORDER BY date ASC
    `;
    const rows = db.prepare(sql).all(...dateClause.params) as any[];
    return rows.map(r => ({
      date: r.date,
      revenue: roundCurrency(r.revenue),
      count: Number(r.count || 0)
    }));
  }

  public getRecentSales(limit = 8) {
    const rows = db.prepare(`
      SELECT s.id, s.receipt_number, s.total_amount, COALESCE(s.payment_channel_name, s.payment_method) as payment_method, s.payment_status, s.created_at,
             u.full_name as cashier_name, c.full_name as customer_name
      FROM sales s
      LEFT JOIN profiles u ON s.cashier_id = u.id
      LEFT JOIN customers c ON s.customer_id = c.id
      ORDER BY s.created_at DESC LIMIT ?
    `).all(limit) as any[];

    return rows.map(r => ({
      ...r,
      total_amount: roundCurrency(r.total_amount)
    }));
  }

  public getTotalItemsPrice(dateClause: DateFilterClause) {
    const { netQtyExpr, netRevenueExpr, validSaleFilter } = getCanonicalNetLineSql('s', 'si', 'pv', 'p');
    const sql = `
      SELECT COALESCE(SUM(${netRevenueExpr}), 0)::numeric(14,2) as total_items_price,
             COALESCE(SUM(${netQtyExpr}), 0) as total_items_sold
      FROM sale_items si
      JOIN sales s ON si.sale_id = s.id
      LEFT JOIN product_variants pv ON si.variant_id = pv.id
      LEFT JOIN products p ON pv.product_id = p.id
      WHERE ${dateClause.sql} AND ${validSaleFilter}
    `;
    const row = db.prepare(sql).get(...dateClause.params) as any;
    return {
      total_items_price: roundCurrency(row?.total_items_price),
      total_items_sold: Number(row?.total_items_sold || 0)
    };
  }

  public getProductTurnoverData(
    dateClause: DateFilterClause,
    period = '30d',
    startDate?: string,
    endDate?: string
  ) {
    const storeTodayExpr = `(CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}')::date`;
    const { netQtyExpr, netRevenueExpr, validSaleFilter } = getCanonicalNetLineSql('s', 'si', 'pv2', 'p2');
    const inclusiveDays = getInclusivePeriodDays(period, startDate, endDate);
    const periodBadge = period === 'custom' ? 'CUSTOM' : `${inclusiveDays}D`;

    const sql = `
      WITH usable_stock AS (
        SELECT
          pv.product_id,
          COALESCE(SUM(
            CASE
              WHEN (inv.expiry_date IS NULL OR inv.expiry_date > ${storeTodayExpr})
                AND (pv.expiry_date IS NULL OR pv.expiry_date > ${storeTodayExpr})
              THEN COALESCE(inv.quantity, 0)
              ELSE 0
            END
          ), 0) as stock_quantity
        FROM product_variants pv
        LEFT JOIN inventory inv ON inv.variant_id = pv.id
        GROUP BY pv.product_id
      ),
      period_sales AS (
        SELECT
          pv2.product_id,
          COALESCE(SUM(${netQtyExpr}), 0) as net_units_sold,
          COALESCE(SUM(${netRevenueExpr}), 0)::numeric(14,2) as net_revenue
        FROM sale_items si
        JOIN sales s ON si.sale_id = s.id
        JOIN product_variants pv2 ON si.variant_id = pv2.id
        JOIN products p2 ON pv2.product_id = p2.id
        WHERE ${dateClause.sql}
          AND ${validSaleFilter}
        GROUP BY pv2.product_id
      ),
      last_sale AS (
        SELECT
          pv3.product_id,
          MAX(s3.created_at) as last_sale_at
        FROM sale_items si3
        JOIN sales s3 ON si3.sale_id = s3.id
        JOIN product_variants pv3 ON si3.variant_id = pv3.id
        WHERE (s3.payment_status IS NULL OR s3.payment_status NOT IN ('cancelled', 'voided', 'refunded'))
        GROUP BY pv3.product_id
      )
      SELECT
        p.id as product_id,
        p.name as product_name,
        p.image_url,
        COALESCE(c.name, 'Uncategorized') as category,
        COALESCE(p.selling_price, 0)::numeric(14,2) as selling_price,
        COALESCE(us.stock_quantity, 0) as stock_quantity,
        COALESCE(ps.net_units_sold, 0) as units_sold,
        COALESCE(ps.net_revenue, 0)::numeric(14,2) as total_revenue,
        ls.last_sale_at
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN usable_stock us ON us.product_id = p.id
      LEFT JOIN period_sales ps ON ps.product_id = p.id
      LEFT JOIN last_sale ls ON ls.product_id = p.id
      WHERE p.status = 'active'
    `;

    const rows = db.prepare(sql).all(...dateClause.params) as any[];
    const nowMs = Date.now();

    const fastMovingStock: any[] = [];
    const slowMovingStock: any[] = [];

    for (const r of rows) {
      const classified = classifyProductTurnover({
        netUnitsSold: Number(r.units_sold || 0),
        stockQuantity: Number(r.stock_quantity || 0),
        netRevenue: Number(r.total_revenue || 0),
        inclusiveDays
      });

      const lastSaleMs = r.last_sale_at ? new Date(r.last_sale_at).getTime() : null;
      const daysSinceLastSale =
        lastSaleMs && Number.isFinite(lastSaleMs)
          ? Math.max(0, Math.floor((nowMs - lastSaleMs) / 86_400_000))
          : null;

      const item = {
        product_id: r.product_id,
        product_name: r.product_name,
        image_url: r.image_url,
        category: r.category,
        stock_quantity: classified.stockQuantity,
        selling_price: roundCurrency(r.selling_price),
        units_sold: classified.netUnitsSold,
        total_revenue: classified.netRevenue,
        daily_sales_velocity: classified.dailySalesVelocity,
        turnover_rate: classified.turnoverRate,
        days_since_last_sale: daysSinceLastSale
      };

      if (classified.classification === 'fast') {
        fastMovingStock.push(item);
      } else if (classified.classification === 'slow') {
        slowMovingStock.push(item);
      }
    }

    fastMovingStock.sort((a, b) => {
      if (b.units_sold !== a.units_sold) return b.units_sold - a.units_sold;
      if (b.daily_sales_velocity !== a.daily_sales_velocity) return b.daily_sales_velocity - a.daily_sales_velocity;
      if (b.total_revenue !== a.total_revenue) return b.total_revenue - a.total_revenue;
      return a.product_name.localeCompare(b.product_name);
    });

    slowMovingStock.sort((a, b) => {
      if (a.units_sold !== b.units_sold) return a.units_sold - b.units_sold;
      const aDays = a.days_since_last_sale ?? 999999;
      const bDays = b.days_since_last_sale ?? 999999;
      if (bDays !== aDays) return bDays - aDays;
      if (b.stock_quantity !== a.stock_quantity) return b.stock_quantity - a.stock_quantity;
      return a.product_name.localeCompare(b.product_name);
    });

    return {
      period_days: inclusiveDays,
      period_badge: periodBadge,
      fast_moving_count: fastMovingStock.length,
      slow_moving_count: slowMovingStock.length,
      fast_moving_stock: fastMovingStock,
      slow_moving_stock: slowMovingStock
    };
  }

  public getSlowMovingStock(dateClause?: DateFilterClause, period = '30d', startDate?: string, endDate?: string) {
    const clause = dateClause || this.buildDateClause(period, startDate, endDate, 's');
    return this.getProductTurnoverData(clause, period, startDate, endDate).slow_moving_stock;
  }

  public getFastMovingStock(dateClause?: DateFilterClause, period = '30d', startDate?: string, endDate?: string) {
    const clause = dateClause || this.buildDateClause(period, startDate, endDate, 's');
    return this.getProductTurnoverData(clause, period, startDate, endDate).fast_moving_stock;
  }

  public getRegisteredItemsSummary() {
    const localDateExpr = `(created_at AT TIME ZONE '${STORE_TIMEZONE}')::date`;
    const storeTodayExpr = `(CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}')::date`;
    const row = db.prepare(`
      SELECT
        COUNT(CASE WHEN ${localDateExpr} = ${storeTodayExpr} THEN 1 END) as registered_today,
        COUNT(CASE WHEN ${localDateExpr} >= (${storeTodayExpr} - INTERVAL '6 days')::date THEN 1 END) as registered_this_week,
        COUNT(CASE WHEN to_char(created_at AT TIME ZONE '${STORE_TIMEZONE}', 'YYYY-MM') = to_char(CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}', 'YYYY-MM') THEN 1 END) as registered_this_month,
        COUNT(*) as total_registered
      FROM products
      WHERE status = 'active'
    `).get() as any;

    return {
      today: Number(row?.registered_today || 0),
      this_week: Number(row?.registered_this_week || 0),
      this_month: Number(row?.registered_this_month || 0),
      total: Number(row?.total_registered || 0)
    };
  }
}

export const reportsRepository = new ReportsRepository();
