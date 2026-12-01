import { PosRepository, posRepository, VariantStockRecord } from './pos.repository.js';
import { CheckoutInput } from './pos.schemas.js';
import { BadRequestError, ConflictError } from '../../errors/AppError.js';
import { generateId, generateReceiptNumber } from '../../utils/idGenerator.js';
import { auditService } from '../audit/audit.service.js';

export class PosService {
  constructor(private readonly repo: PosRepository = posRepository) {}

  public getSessionStatus() {
    const active = this.repo.getActiveCashSession();
    if (!active) {
      return { has_open_session: false, session: null };
    }
    return {
      has_open_session: true,
      session: {
        id: active.id,
        opened_at: active.opened_at,
        opened_by_name: active.opened_by_name,
        status: active.status
      }
    };
  }

  public async processCheckout(cashierId: string, input: CheckoutInput) {
    // 1. Idempotency Check
    if (input.idempotency_key) {
      const existing = this.repo.findExistingSaleByIdempotencyKey(input.idempotency_key);
      if (existing) {
        return {
          idempotentReplay: true,
          message: 'Transaction already completed (Idempotent replay)',
          sale: existing.sale,
          items: existing.items
        };
      }
    }

    const activeSessionPrecheck = this.repo.getActiveCashSession();
    if (!activeSessionPrecheck) {
      throw new ConflictError('No cash session is open. Open a cash session before processing POS sales.');
    }

    const businessSettings = this.repo.getBusinessSettings();
    const { tax_rate, allow_negative_inventory } = businessSettings;

    // Resolve & validate Payment Channel if provided
    let resolvedChannel: any = null;
    if (input.payment_channel_id) {
      resolvedChannel = this.repo.getPaymentChannelById(input.payment_channel_id);
      if (!resolvedChannel) {
        throw new BadRequestError('Selected payment channel does not exist.');
      }
      if (!Number(resolvedChannel.is_active ?? 1)) {
        throw new BadRequestError(`Payment channel "${resolvedChannel.name}" has been retired.`);
      }
      if (Number(resolvedChannel.ask_reference || 0) === 1 && !(input.payment_reference && input.payment_reference.trim())) {
        throw new BadRequestError(`Please enter a payment reference number for ${resolvedChannel.name}.`);
      }
    }

    const effectivePaymentMethod = resolvedChannel ? resolvedChannel.name : input.payment_method;
    const effectiveReference = input.payment_reference?.trim() || null;

    // 2. Validate Items & Compute Financials in Integer Cents
    let subtotalCents = 0;
    const validatedItems: Array<{
      variant: VariantStockRecord;
      quantity: number;
      itemTotalCents: number;
    }> = [];

    for (const item of input.cart_items) {
      const variant = this.repo.getVariantWithStock(item.variant_id);
      if (!variant) {
        throw new BadRequestError(`Product variant ID ${item.variant_id} does not exist.`);
      }

      if (variant.status === 'pending_approval') {
        throw new BadRequestError(`Product "${variant.product_name}" is pending administrator approval and cannot be sold.`);
      }

      if (variant.status === 'rejected') {
        throw new BadRequestError(`Product "${variant.product_name}" was rejected by administrator and cannot be sold.`);
      }

      if (variant.status !== 'active') {
        throw new BadRequestError(`Product "${variant.product_name}" is not active for sale (status: ${variant.status}).`);
      }

      if (!allow_negative_inventory && variant.stock_quantity < item.quantity) {
        throw new BadRequestError(
          `Insufficient inventory for "${variant.product_name} (${variant.size} / ${variant.color})". Available: ${variant.stock_quantity}, Requested: ${item.quantity}`
        );
      }

      const itemTotalCents = variant.selling_price_cents * item.quantity;
      subtotalCents += itemTotalCents;

      validatedItems.push({
        variant,
        quantity: item.quantity,
        itemTotalCents
      });
    }

    // 3. Discount & Tax Calculation (Exact Integer Math)
    let discountCents = 0;
    if (input.discount_type === 'percentage') {
      const pct = Math.min(100, Math.max(0, input.discount_amount));
      discountCents = Math.round((subtotalCents * pct) / 100);
    } else {
      discountCents = Math.min(subtotalCents, Math.round(input.discount_amount * 100));
    }

    const taxableAmountCents = Math.max(0, subtotalCents - discountCents);
    const shouldIncludeVat = input.include_vat !== false;
    const effectiveTaxRate = shouldIncludeVat ? tax_rate : 0;
    const taxCents = shouldIncludeVat ? Math.round(taxableAmountCents * tax_rate) : 0;
    const grandTotalCents = taxableAmountCents + taxCents;

    const saleId = generateId('sale');
    const receiptNumber = generateReceiptNumber();

    // 4. Atomic Database Execution
    const result = this.repo.executeTransaction(() => {
      // Re-verify open cash session inside atomic transaction so stale state or concurrent close cannot slip through
      const activeCashSession = this.repo.getActiveCashSession();
      if (!activeCashSession) {
        throw new ConflictError('No cash session is open. Open a cash session before processing POS sales.');
      }

      // Insert Sale
      this.repo.insertSale({
        id: saleId,
        receiptNumber,
        cashierId,
        customerId: input.customer_id || null,
        subtotalCents,
        discountCents,
        discountType: input.discount_type,
        taxRate: effectiveTaxRate,
        taxCents,
        totalCents: grandTotalCents,
        paymentMethod: effectivePaymentMethod,
        paymentChannelId: resolvedChannel?.id || null,
        paymentChannelName: resolvedChannel?.name || effectivePaymentMethod,
        paymentReference: effectiveReference,
        cashSessionId: activeCashSession.id,
        notes: input.notes || null,
        idempotencyKey: input.idempotency_key || null
      });

      // Insert Items & Decrement Stock
      for (const { variant, quantity, itemTotalCents } of validatedItems) {
        this.repo.insertSaleItem({
          id: generateId('si'),
          saleId,
          variantId: variant.id,
          productName: variant.product_name,
          variantDetails: `${variant.size} · ${variant.color}`,
          quantity,
          unitPriceCents: variant.selling_price_cents,
          costPriceCents: variant.purchase_price_cents,
          totalCents: itemTotalCents
        });

        this.repo.deductInventory(variant.id, quantity);

        const newStock = variant.stock_quantity - quantity;
        this.repo.logInventoryMovement({
          id: generateId('mov'),
          variantId: variant.id,
          prevQty: variant.stock_quantity,
          qtyChanged: -quantity,
          newQty: newStock,
          refNumber: receiptNumber,
          userId: cashierId
        });

        if (newStock <= variant.min_threshold) {
          auditService.notify(
            'low_stock',
            `Low Stock: ${variant.product_name}`,
            `${variant.product_name} (${variant.size} / ${variant.color}) reached ${newStock} units.`,
            '/inventory'
          );
        }
      }

      // Record Payment
      const paymentId = generateId('pay');
      this.repo.insertPayment(
        paymentId,
        saleId,
        effectivePaymentMethod,
        grandTotalCents,
        effectiveReference || `TXN_${Date.now()}`,
        resolvedChannel?.id || null,
        resolvedChannel?.name || effectivePaymentMethod
      );

      // Shift Update
      const isCashDrawer = resolvedChannel ? resolvedChannel.kind === 'cash_drawer' : input.payment_method === 'cash';
      const cashCents = isCashDrawer ? grandTotalCents : 0;
      const cardCents = !isCashDrawer ? grandTotalCents : 0;
      this.repo.updateActiveShiftStats(cashierId, cashCents, cardCents, grandTotalCents);

      return {
        saleId,
        receiptNumber,
        cashSessionId: activeCashSession.id,
        totalAmount: grandTotalCents / 100
      };
    });

    auditService.log(cashierId, 'POS_CHECKOUT', 'SALE', saleId, {
      sale_number: receiptNumber,
      total: grandTotalCents / 100,
      cashSessionId: result.cashSessionId,
      include_vat: shouldIncludeVat,
      vat_amount: taxCents / 100
    });

    return {
      message: 'Sale completed successfully.',
      receipt: {
        id: result.saleId,
        receipt_number: result.receiptNumber,
        subtotal: subtotalCents / 100,
        discount_amount: discountCents / 100,
        include_vat: shouldIncludeVat,
        tax_rate: effectiveTaxRate,
        tax_amount: taxCents / 100,
        vat_amount: taxCents / 100,
        total_amount: result.totalAmount,
        payment_method: effectivePaymentMethod,
        payment_channel_id: resolvedChannel?.id || null,
        payment_channel_name: resolvedChannel?.name || effectivePaymentMethod,
        payment_reference: effectiveReference,
        cashier_id: cashierId,
        cashier_name: this.repo.getCashierName(cashierId),
        items: validatedItems.map(({ variant, quantity, itemTotalCents }) => ({
          product_name: variant.product_name,
          variant_details: `${variant.size} · ${variant.color}`,
          quantity,
          unit_price: variant.selling_price_cents / 100,
          total: itemTotalCents / 100
        })),
        settings: {
          business_name: businessSettings.business_name,
          tagline: businessSettings.tagline,
          phone: businessSettings.phone,
          email: businessSettings.email,
          address: businessSettings.address,
          currency_symbol: businessSettings.currency_symbol,
          receipt_header: businessSettings.receipt_header,
          receipt_footer: businessSettings.receipt_footer
        },
        created_at: new Date().toISOString()
      }
    };
  }
}

export const posService = new PosService();

