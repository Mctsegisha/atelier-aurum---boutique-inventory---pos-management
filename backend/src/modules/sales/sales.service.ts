import { SalesRepository, salesRepository, SalesListFilters } from './sales.repository.js';
import { db } from '../../database/connection.js';
import { AuthUser } from '../../middleware/authenticate.js';
import { generateId } from '../../utils/idGenerator.js';
import { auditService } from '../audit/audit.service.js';
import { NotFoundError, BadRequestError, ValidationError } from '../../errors/AppError.js';
import { computeCanonicalLineRefund, roundCurrency } from '../reports/reports.helpers.js';

export class SalesService {
  constructor(private readonly repo: SalesRepository = salesRepository) {}

  private buildFilters(user: AuthUser, query: any): SalesListFilters {
    const isCashier = user.role === 'sales';
    return {
      cashierId: isCashier ? user.id : (query.cashierId && query.cashierId !== 'all' ? String(query.cashierId) : undefined),
      paymentMethod: query.paymentMethod as string,
      status: query.status as string,
      period: query.period as string,
      startDate: query.startDate as string,
      endDate: query.endDate as string,
      search: query.search as string,
      limit: query.limit ? Number(query.limit) : 200
    };
  }

  public getSales(user: AuthUser, query: any) {
    const filters = this.buildFilters(user, query);
    const rows = this.repo.getAll(filters);
    if (query.includeSummary === '1' || query.includeSummary === 'true') {
      const kpis = this.repo.getFilteredSummary(filters);
      return { sales: rows, kpis };
    }
    return rows;
  }

  public getSaleById(id: string) {
    const result = this.repo.getById(id);
    if (!result) {
      throw new NotFoundError('Sale not found.');
    }
    return result;
  }

  public processRefund(saleId: string, user: AuthUser, body: any) {
    const { refund_amount, reason, items = [], restock } = body;
    const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId) as any;

    if (!sale) {
      throw new NotFoundError('Original sale record not found.');
    }

    if (sale.payment_status === 'refunded' || sale.payment_status === 'cancelled' || sale.payment_status === 'voided') {
      throw new BadRequestError('This sale has already been fully refunded or voided.');
    }

    const saleItems = db.prepare(`
      SELECT
        si.*,
        COALESCE(NULLIF(si.cost_price, 0), pv.purchase_price, p.purchase_price, 0) as historical_cost,
        COALESCE((SELECT SUM(ri.quantity) FROM refund_items ri WHERE ri.sale_item_id = si.id), 0) as previously_refunded_qty
      FROM sale_items si
      LEFT JOIN product_variants pv ON si.variant_id = pv.id
      LEFT JOIN products p ON pv.product_id = p.id
      WHERE si.sale_id = ?
    `).all(saleId) as any[];

    const totalAmountCents = Math.round(Number(sale.total_amount || 0) * 100);
    const currentRefundedCents = Math.round(Number(sale.refunded_amount || 0) * 100);
    const maxRefundableCents = Math.max(0, totalAmountCents - currentRefundedCents);

    if (maxRefundableCents <= 0) {
      throw new BadRequestError('No remaining refundable balance on this sale.');
    }

    const subtotalCents = Math.round(Number(sale.subtotal || 0) * 100);
    const discountCents = Math.round(Number(sale.discount_amount || 0) * 100);
    const taxCents = Math.round(Number(sale.tax_amount || 0) * 100);
    const taxableBaseCents = Math.max(0, subtotalCents - discountCents);
    const discountRatio = subtotalCents > 0 ? Math.min(1, Math.max(0, discountCents / subtotalCents)) : 0;
    const hasVat = taxCents > 0 && taxableBaseCents > 0;
    const effectiveVatRate = hasVat
      ? (Number(sale.tax_rate) > 0 ? Number(sale.tax_rate) : taxCents / taxableBaseCents)
      : 0;

    const existingNetRefundedRow = db.prepare(`
      SELECT
        COALESCE(SUM(COALESCE(refunded_net_amount, 0)), 0) as prev_net,
        COALESCE(SUM(COALESCE(refunded_vat_amount, 0)), 0) as prev_vat
      FROM refunds
      WHERE sale_id = ?
    `).get(saleId) as any;
    const prevNetRefundedCents = Math.round(Number(existingNetRefundedRow?.prev_net || 0) * 100);
    const prevVatRefundedCents = Math.round(Number(existingNetRefundedRow?.prev_vat || 0) * 100);
    const remainingNetCents = Math.max(0, taxableBaseCents - prevNetRefundedCents);
    const remainingVatCents = Math.max(0, taxCents - prevVatRefundedCents);

    const itemById = new Map<string, any>();
    for (const si of saleItems) {
      itemById.set(si.id, si);
    }

    const requestedItems = Array.isArray(items)
      ? items.filter((it: any) => Number(it.quantity || 0) > 0)
      : [];

    const normalizedLines: Array<{
      saleItem: any;
      quantity: number;
      restockItem: number;
      refundedGross: number;
      refundedNet: number;
      refundedVat: number;
      returnedCogs: number;
    }> = [];

    let totalReturnedUnitsNow = 0;
    let totalRemainingUnitsBefore = saleItems.reduce(
      (sum, si) => sum + Math.max(0, Number(si.quantity) - Number(si.previously_refunded_qty || 0)),
      0
    );

    if (requestedItems.length > 0) {
      for (const reqIt of requestedItems) {
        const si = itemById.get(reqIt.sale_item_id);
        if (!si) {
          throw new ValidationError(`Sale item ${reqIt.sale_item_id} does not belong to this sale.`);
        }
        const qty = Math.round(Number(reqIt.quantity));
        const prevQty = Number(si.previously_refunded_qty || 0);
        const remQty = Math.max(0, Number(si.quantity) - prevQty);
        if (qty <= 0 || qty > remQty) {
          throw new ValidationError(
            `Cannot refund ${qty} unit(s) of "${si.product_name}". Remaining un-refunded quantity: ${remQty}.`
          );
        }

        const unitCostAtSale = Number(si.historical_cost || 0);
        const calc = computeCanonicalLineRefund({
          unitNetPrice: Number(si.unit_price || 0),
          unitCostAtSale,
          lineSubtotalNet: Number(si.total || 0),
          discountRatio,
          vatRate: effectiveVatRate,
          refundedQty: qty
        });

        const restockFlag =
          reqIt.restock_item !== undefined
            ? (Number(reqIt.restock_item) === 1 || reqIt.restock_item === true ? 1 : 0)
            : reqIt.restock !== undefined
            ? (Number(reqIt.restock) === 1 || reqIt.restock === true ? 1 : 0)
            : restock !== undefined
            ? (Number(restock) === 1 || restock === true ? 1 : 0)
            : 1;

        totalReturnedUnitsNow += qty;
        normalizedLines.push({
          saleItem: si,
          quantity: qty,
          restockItem: restockFlag,
          refundedGross: calc.refundedGross,
          refundedNet: calc.refundedNet,
          refundedVat: calc.refundedVat,
          returnedCogs: calc.returnedCogs
        });
      }
    }

    const isAllRemainingItemsReturned =
      requestedItems.length > 0 &&
      totalRemainingUnitsBefore > 0 &&
      totalReturnedUnitsNow === totalRemainingUnitsBefore;

    let finalGrossCents = 0;
    let finalNetCents = 0;
    let finalVatCents = 0;
    let finalReturnedCogsCents = normalizedLines.reduce(
      (sum, l) => sum + Math.round(l.returnedCogs * 100),
      0
    );

    if (normalizedLines.length > 0) {
      const computedGrossCents = normalizedLines.reduce((sum, l) => sum + Math.round(l.refundedGross * 100), 0);
      const computedNetCents = normalizedLines.reduce((sum, l) => sum + Math.round(l.refundedNet * 100), 0);
      const computedVatCents = normalizedLines.reduce((sum, l) => sum + Math.round(l.refundedVat * 100), 0);

      if (isAllRemainingItemsReturned && (refund_amount === undefined || Math.abs(Math.round(Number(refund_amount) * 100) - maxRefundableCents) <= 2)) {
        finalGrossCents = maxRefundableCents;
        finalNetCents = remainingNetCents;
        finalVatCents = remainingVatCents;
        if (normalizedLines.length === 1) {
          normalizedLines[0].refundedGross = finalGrossCents / 100;
          normalizedLines[0].refundedNet = finalNetCents / 100;
          normalizedLines[0].refundedVat = finalVatCents / 100;
        }
      } else if (refund_amount !== undefined && Math.abs(Math.round(Number(refund_amount) * 100) - computedGrossCents) > 2) {
        // Explicit custom partial amount alongside item restocking: derive VAT & Net deterministically from gross
        const requestedCents = Math.round(Number(refund_amount) * 100);
        if (requestedCents <= 0 || requestedCents > maxRefundableCents) {
          throw new ValidationError(
            `Invalid refund amount (${(requestedCents / 100).toFixed(2)} ETB). Maximum refundable: ${(maxRefundableCents / 100).toFixed(2)} ETB.`
          );
        }
        finalGrossCents = requestedCents;
        finalVatCents = hasVat
          ? Math.round((finalGrossCents - finalGrossCents / (1 + effectiveVatRate)))
          : 0;
        finalNetCents = Math.min(remainingNetCents, Math.max(0, finalGrossCents - finalVatCents));
      } else {
        finalGrossCents = Math.min(maxRefundableCents, computedGrossCents);
        finalVatCents = Math.min(remainingVatCents, computedVatCents);
        finalNetCents = Math.min(remainingNetCents, Math.max(0, finalGrossCents - finalVatCents));
        if (computedNetCents > 0 && finalNetCents === 0 && !hasVat) {
          finalNetCents = finalGrossCents;
        }
      }
    } else {
      // Amount-only refund (no item rows passed)
      const requestedCents = Math.round(Number(refund_amount || 0) * 100);
      if (requestedCents <= 0 || requestedCents > maxRefundableCents) {
        throw new ValidationError(
          `Invalid refund amount (${(requestedCents / 100).toFixed(2)} ETB). Maximum refundable: ${(maxRefundableCents / 100).toFixed(2)} ETB.`
        );
      }
      finalGrossCents = requestedCents;
      finalVatCents = hasVat
        ? Math.round(finalGrossCents - finalGrossCents / (1 + effectiveVatRate))
        : 0;
      finalNetCents = Math.min(remainingNetCents, Math.max(0, finalGrossCents - finalVatCents));
    }

    const requestedAmount = finalGrossCents / 100;
    const refundedNetAmount = finalNetCents / 100;
    const refundedVatAmount = finalVatCents / 100;
    const returnedCogs = finalReturnedCogsCents / 100;

    const refundId = generateId('ref');
    const newTotalRefundedCents = currentRefundedCents + finalGrossCents;
    const newTotalRefunded = newTotalRefundedCents / 100;
    const netRemainingUnitsAfter = Math.max(0, totalRemainingUnitsBefore - totalReturnedUnitsNow);
    const isFullByAmount = newTotalRefundedCents >= totalAmountCents - 1;
    const newStatus = isAllRemainingItemsReturned || isFullByAmount ? 'refunded' : 'partial_refund';

    this.repo.executeTransaction(() => {
      db.prepare(`
        INSERT INTO refunds (
          id, sale_id, receipt_number, authorized_by_id, cashier_id,
          refund_amount, refunded_net_amount, refunded_vat_amount, returned_cogs, reason
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        refundId,
        saleId,
        sale.receipt_number,
        user.id,
        user.id,
        requestedAmount,
        refundedNetAmount,
        refundedVatAmount,
        returnedCogs,
        reason
      );

      db.prepare(`
        UPDATE sales SET
          refunded_amount = ?,
          payment_status = ?,
          is_refunded = 1
        WHERE id = ?
      `).run(newTotalRefunded, newStatus, saleId);

      const insertRefundItem = db.prepare(`
        INSERT INTO refund_items (
          id, refund_id, sale_item_id, variant_id, quantity, restock_item,
          refund_amount, refunded_net_amount, refunded_vat_amount, returned_cogs
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const restockStmt = db.prepare(`
        UPDATE inventory SET quantity = quantity + ?, updated_at = CURRENT_TIMESTAMP WHERE variant_id = ?
      `);

      const movStmt = db.prepare(`
        INSERT INTO inventory_movements (id, variant_id, previous_quantity, quantity_changed, new_quantity, movement_type, reason, reference_id, user_id)
        VALUES (?, ?, ?, ?, ?, 'return', ?, ?, ?)
      `);

      for (const line of normalizedLines) {
        const refItemId = generateId('rfi');
        insertRefundItem.run(
          refItemId,
          refundId,
          line.saleItem.id,
          line.saleItem.variant_id,
          line.quantity,
          line.restockItem,
          line.refundedGross,
          line.refundedNet,
          line.refundedVat,
          line.returnedCogs
        );

        if (line.restockItem === 1 && line.quantity > 0) {
          const inv = db.prepare('SELECT quantity FROM inventory WHERE variant_id = ?').get(line.saleItem.variant_id) as any;
          const prev = inv ? Number(inv.quantity) : 0;
          const next = prev + line.quantity;

          restockStmt.run(line.quantity, line.saleItem.variant_id);
          movStmt.run(
            generateId('mov'),
            line.saleItem.variant_id,
            prev,
            line.quantity,
            next,
            `Customer return: ${reason}`,
            refundId,
            user.id
          );
        }
      }

      auditService.notify(
        'refund_issued',
        `Refund Processed: ${requestedAmount.toFixed(2)} ETB`,
        `Receipt ${sale.receipt_number} was authorized for ${requestedAmount.toFixed(2)} ETB refund by ${user.full_name}.`,
        '/sales'
      );
    });

    auditService.log(user.id, 'REFUND_PROCESSED', 'SALE', saleId, {
      receiptNumber: sale.receipt_number,
      refundAmount: requestedAmount,
      refundedNetAmount,
      refundedVatAmount,
      returnedCogs,
      newStatus,
      reason
    });

    const netRevenueRemaining = newStatus === 'refunded' ? 0 : roundCurrency(Math.max(0, (taxableBaseCents - prevNetRefundedCents - finalNetCents) / 100));

    return {
      message: 'Refund authorized and processed successfully.',
      refund_id: refundId,
      refund_amount: requestedAmount,
      refunded_net_amount: refundedNetAmount,
      refunded_vat_amount: refundedVatAmount,
      returned_cogs: returnedCogs,
      new_payment_status: newStatus,
      net_items_sold: newStatus === 'refunded' ? 0 : netRemainingUnitsAfter,
      net_revenue: netRevenueRemaining
    };
  }
}

export const salesService = new SalesService();

