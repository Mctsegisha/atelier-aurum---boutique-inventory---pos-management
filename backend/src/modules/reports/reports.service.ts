import { ReportsRepository, reportsRepository } from './reports.repository.js';
import { AuthUser } from '../../middleware/authenticate.js';
import { SettleCreditInput } from './reports.schemas.js';
import { auditService } from '../audit/audit.service.js';
import { NotFoundError, BadRequestError, ForbiddenError } from '../../errors/AppError.js';

export class ReportsService {
  constructor(private readonly repo: ReportsRepository = reportsRepository) {}

  private assertAdminReportAccess(user?: AuthUser): void {
    if (user && user.role !== 'admin') {
      throw new ForbiddenError('Store Reports and Financial Analytics are restricted to System Administrators.');
    }
  }

  private assertDashboardAccess(user?: AuthUser): void {
    if (user && user.role !== 'admin' && user.role !== 'store_person') {
      throw new ForbiddenError('Dashboard analytics are restricted to Admin and Store Person roles.');
    }
  }

  // ==========================================
  // TAB 1: SALES REPORT
  // ==========================================
  public getSalesReport(
    period: string,
    groupBy: 'day' | 'week' | 'month' = 'day',
    startDate?: string,
    endDate?: string,
    user?: AuthUser
  ) {
    this.assertAdminReportAccess(user);
    const dateClause = this.repo.buildDateClause(period, startDate, endDate, 's');
    return this.repo.getSalesReportData(dateClause, groupBy, period, startDate, endDate);
  }

  // ==========================================
  // TAB 2: P&L REPORT
  // ==========================================
  public getPnlReport(period: string, startDate?: string, endDate?: string, user?: AuthUser) {
    this.assertAdminReportAccess(user);
    const dateClause = this.repo.buildDateClause(period, startDate, endDate, 's');
    return this.repo.getPnlReportData(dateClause, period, startDate, endDate);
  }

  // ==========================================
  // TAB 3: STOCK VALUE REPORT
  // ==========================================
  public getStockValueReport(user?: AuthUser) {
    this.assertAdminReportAccess(user);
    return this.repo.getStockValueReportData();
  }

  // ==========================================
  // TAB 4: CHANNELS REPORT
  // ==========================================
  public getChannelsReport(period: string, startDate?: string, endDate?: string, user?: AuthUser) {
    this.assertAdminReportAccess(user);
    const dateClause = this.repo.buildDateClause(period, startDate, endDate, 's');
    return this.repo.getChannelsReportData(dateClause);
  }

  // ==========================================
  // TAB 5: OWED TO US REPORT
  // ==========================================
  public getOwedToUsReport(user?: AuthUser) {
    this.assertAdminReportAccess(user);
    return this.repo.getOwedToUsReportData();
  }

  public settleCustomerCredit(user: AuthUser, input: SettleCreditInput) {
    this.assertAdminReportAccess(user);
    const { customer_id, amount, payment_method, notes } = input;
    if (amount <= 0) {
      throw new BadRequestError('Settlement amount must be positive.');
    }

    const updated = this.repo.settleCustomerCredit(customer_id, amount);
    if (!updated) {
      throw new NotFoundError(`Customer with ID ${customer_id} not found.`);
    }

    auditService.log(user.id, 'SETTLE_CUSTOMER_CREDIT', 'CUSTOMER', customer_id, {
      amount,
      payment_method,
      notes,
      remaining_balance: updated.outstanding_balance
    });

    return updated;
  }

  // ==========================================
  // TAB 6: WASTAGE REPORT
  // ==========================================
  public getWastageReport(
    atRiskDays = 30,
    period = '30d',
    startDate?: string,
    endDate?: string,
    user?: AuthUser
  ) {
    this.assertAdminReportAccess(user);
    return this.repo.getWastageReportData(atRiskDays, period, startDate, endDate);
  }

  public getTurnoverReport(period: string, startDate?: string, endDate?: string, user?: AuthUser) {
    this.assertDashboardAccess(user);
    const dateClause = this.repo.buildDateClause(period, startDate, endDate, 's');
    return this.repo.getProductTurnoverData(dateClause, period, startDate, endDate);
  }

  // ==========================================
  // BACKWARDS-COMPATIBLE DASHBOARD REPORT
  // ==========================================
  public getDashboardData(user: AuthUser, period: string, startDate?: string, endDate?: string) {
    this.assertDashboardAccess(user);
    const role = user.role;
    const isAdmin = role === 'admin';
    const dateClause = this.repo.buildDateClause(period, startDate, endDate, 's');

    // 1. General Boutique Inventory Stats & Valuations
    const generalStats = this.repo.getGeneralStats();

    // 2. Sales Summary in period
    const salesSummary = this.repo.getSalesSummary(dateClause, undefined);

    // Net Sales = Total Revenue minus VAT tax and any refunds (pre-tax product revenue)
    const netSales = Math.max(0, salesSummary.total_revenue - salesSummary.total_tax - salesSummary.total_refunds);
    const averageBasket =
      salesSummary.total_transactions > 0
        ? Math.round((netSales / salesSummary.total_transactions) * 100) / 100
        : 0;

    // 3. Financial Cost & Profit (Admin ONLY — never fetch or expose gross profit / COGS to Store Person)
    const { total_expenses: totalExpenses } = this.repo.getExpensesSummary(period, startDate, endDate);
    let adminFinancialStats: {
      cogs: number;
      gross_profit: number;
      gross_margin_percent: number;
      net_profit: number;
    } | null = null;

    if (isAdmin) {
      const { total_cogs: totalCogs } = this.repo.getCogsSummary(dateClause);
      const grossProfit = Math.max(0, netSales - totalCogs);
      const netProfit = grossProfit - totalExpenses;
      const marginBase = netSales > 0 ? netSales : salesSummary.total_revenue;
      const grossMarginPercent = marginBase > 0 ? Math.round((grossProfit / marginBase) * 100) : 0;
      adminFinancialStats = {
        cogs: totalCogs,
        gross_profit: grossProfit,
        gross_margin_percent: grossMarginPercent,
        net_profit: netProfit
      };
    }

    // 4. Breakdown Datasets
    const categoryBreakdown = this.repo.getCategoryBreakdown(dateClause);
    const topGarments = this.repo.getTopSellingGarments(dateClause);
    const paymentBreakdown = this.repo.getPaymentBreakdown(dateClause);
    const staffSales = this.repo.getStaffSalesBreakdown(dateClause);
    const salesOverTime = this.repo.getSalesOverTime(dateClause);
    const recentSales = this.repo.getRecentSales(8);

    // 5. Total Items Price, Dynamic Period Turnover (Slow-Moving & Fast-Moving), & Registered Items Summary
    const totalItemsData = this.repo.getTotalItemsPrice(dateClause);
    const turnoverData = this.repo.getProductTurnoverData(dateClause, period, startDate, endDate);
    const slowMovingStock = turnoverData.slow_moving_stock;
    const fastMovingStock = turnoverData.fast_moving_stock;
    const registeredItemsSummary = this.repo.getRegisteredItemsSummary();

    const stats = {
      total_revenue: salesSummary.total_revenue,
      gross_sales: salesSummary.gross_sales,
      total_discounts: salesSummary.total_discounts,
      total_tax: salesSummary.total_tax,
      total_refunds: salesSummary.total_refunds,
      net_sales: netSales,
      total_items_price: totalItemsData.total_items_price,
      total_items_sold: totalItemsData.total_items_sold,
      ...(adminFinancialStats ?? {}),
      total_expenses: totalExpenses,
      total_transactions: salesSummary.total_transactions,
      average_basket: averageBasket,
      total_stock: generalStats.totalStock,
      total_variants: generalStats.totalVariants,
      total_products: generalStats.totalProducts,
      low_stock_count: generalStats.lowStockCount,
      slow_moving_count: turnoverData.slow_moving_count,
      slowMovingCount: turnoverData.slow_moving_count,
      fast_moving_count: turnoverData.fast_moving_count,
      period_days: turnoverData.period_days,
      period_badge: turnoverData.period_badge,
      registered_items_summary: registeredItemsSummary,
      inventory_retail_value: generalStats.inventoryRetailValue,
      inventory_cost_value: generalStats.inventoryCostValue
    };

    const charts = {
      sales_over_time: salesOverTime,
      sales_by_category: categoryBreakdown.map((c) => ({
        category: c.category_name,
        value: c.revenue,
        count: c.items_sold
      })),
      top_products: topGarments.map((g) => ({
        product_name: g.name,
        total_qty: g.units_sold,
        total_revenue: g.total_revenue,
        image_url: g.image_url
      })),
      payment_methods: paymentBreakdown.map((p) => ({
        payment_method: p.payment_method,
        amount: p.total,
        count: p.count
      })),
      cashier_performance: staffSales.map((s) => ({
        cashier_name: s.full_name,
        role: s.role,
        transactions_count: s.total_transactions,
        total_generated: s.total_revenue
      })),
      slow_moving_stock: slowMovingStock,
      fast_moving_stock: fastMovingStock
    };

    return {
      period,
      stats,
      charts,
      recent_sales: recentSales
    };
  }
}

export const reportsService = new ReportsService();
