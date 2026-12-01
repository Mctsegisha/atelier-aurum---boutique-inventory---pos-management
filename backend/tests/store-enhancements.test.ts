import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAssetSchema, updateAssetSchema } from '../src/modules/assets/assets.schemas.js';
import { createPoSchema, sendPoEmailSchema, createSupplierSchema, quickCreateProductSchema, createCustomerRequestSchema, recordPoPaymentSchema } from '../src/modules/suppliers/suppliers.schemas.js';
import { checkoutSchema } from '../src/modules/pos/pos.schemas.js';
import { PosService } from '../src/modules/pos/pos.service.js';
import { processRefundSchema } from '../src/modules/sales/sales.schemas.js';
import { openCashSessionSchema, closeCashSessionSchema } from '../src/modules/cash-sessions/cash-sessions.schemas.js';
import { requireRole } from '../src/middleware/authorize.js';
import { ConflictError, ForbiddenError } from '../src/errors/AppError.js';
import { createUserSchema, updateUserSchema, resetPasswordSchema } from '../src/modules/users/users.schemas.js';
import { updateSettingsSchema, backupQuerySchema, restoreBackupSchema, createPaymentChannelSchema } from '../src/modules/settings/settings.schemas.js';
import {
  roundCurrency,
  computeMarginPercent,
  getInclusivePeriodDays,
  formatHourLabel12h,
  getCanonicalActiveSaleFilter,
  getCanonicalNetLineSql,
  computeReplenishmentMetrics,
  computeCanonicalLineRefund,
  classifyProductTurnover
} from '../src/modules/reports/reports.helpers.js';

describe('Asset Registration Validation Schemas', () => {
  it('should validate a complete asset registration payload', () => {
    const parsed = createAssetSchema.body.parse({
      asset_tag: 'AST-2026-0001',
      name: 'Epson Thermal Receipt Printer',
      category: 'POS & IT Equipment',
      serial_number: 'SN-998811',
      purchase_cost: 18500,
      condition: 'new',
      location: 'Checkout Counter',
      status: 'active'
    });
    assert.equal(parsed.name, 'Epson Thermal Receipt Printer');
    assert.equal(parsed.purchase_cost, 18500);
    assert.equal(parsed.condition, 'new');
  });

  it('should reject asset registration with negative purchase cost or missing name', () => {
    assert.throws(() =>
      createAssetSchema.body.parse({
        name: '',
        category: 'POS & IT Equipment',
        purchase_cost: 100
      })
    );
    assert.throws(() =>
      createAssetSchema.body.parse({
        name: 'Display Stand',
        category: 'Store Fixtures & Display',
        purchase_cost: -50
      })
    );
  });

  it('should validate partial asset update payload', () => {
    const parsed = updateAssetSchema.body.parse({
      condition: 'needs_repair',
      status: 'maintenance'
    });
    assert.equal(parsed.condition, 'needs_repair');
    assert.equal(parsed.status, 'maintenance');
  });
});

describe('Suppliers PO Custom Line Items & Email Schemas', () => {
  it('should accept mixed catalog and custom/uncatalogued line items', () => {
    const parsed = createPoSchema.body.parse({
      supplier_id: 'sup_1',
      notes: 'Deliver to Hirbit Collection main branch',
      items: [
        { is_custom: false, variant_id: 'var_1', quantity_ordered: 5, unit_cost: 1200 },
        { is_custom: true, item_name: 'Custom Velvet Gift Boxes', item_sku: 'BOX-CUSTOM', quantity_ordered: 100, unit_cost: 45 }
      ]
    });
    assert.equal(parsed.items.length, 2);
    assert.equal(parsed.items[1].is_custom, true);
    assert.equal(parsed.items[1].item_name, 'Custom Velvet Gift Boxes');
  });

  it('should reject custom line item without item_name', () => {
    assert.throws(() =>
      createPoSchema.body.parse({
        supplier_id: 'sup_1',
        items: [{ is_custom: true, item_name: '', quantity_ordered: 2, unit_cost: 100 }]
      })
    );
  });

  it('should validate sendPoEmailSchema payload', () => {
    const parsed = sendPoEmailSchema.body.parse({
      to_email: 'orders@supplier.com',
      subject: 'Purchase Order PO-2026-001 — Hirbit Collection',
      message: 'Please process our purchase order.'
    });
    assert.equal(parsed.to_email, 'orders@supplier.com');
  });
});

describe('Settings, Backup Export & Restore Schemas', () => {
  it('should validate backupQuerySchema for daily, weekly, monthly, custom, and all ranges', () => {
    for (const range of ['daily', 'weekly', 'monthly', 'all'] as const) {
      const parsed = backupQuerySchema.query.parse({ range });
      assert.equal(parsed.range, range);
    }

    const custom = backupQuerySchema.query.parse({
      range: 'custom',
      start_date: '2026-11-01',
      end_date: '2026-11-28'
    });
    assert.equal(custom.range, 'custom');
    assert.equal(custom.start_date, '2026-11-01');
  });

  it('should validate restoreBackupSchema payload', () => {
    const parsed = restoreBackupSchema.body.parse({
      version: '1.0',
      exported_at: '2026-11-28T00:00:00.000Z',
      data: {
        business_settings: [{ id: 'cfg_default', business_name: 'Hirbit Collection' }]
      }
    });
    assert.equal(parsed.data.business_settings.length, 1);
  });

  it('should validate updateSettingsSchema with empty optional strings and numeric flags', () => {
    const parsed = updateSettingsSchema.body.parse({
      business_name: 'Hirbit Collection',
      tagline: '',
      email: '',
      tax_rate: 0.15,
      allow_negative_inventory: 0
    });
    assert.equal(parsed.business_name, 'Hirbit Collection');
    assert.equal(parsed.tax_rate, 0.15);
  });
});

describe('Purchases Redesign, Supplier TIN/AC, Quick Product & Customer Requests', () => {
  it('should validate createSupplierSchema with tin and account_number', () => {
    const parsed = createSupplierSchema.body.parse({
      company_name: 'Addis Textile Wholesalers',
      phone: '+251911223344',
      tin: '0045123890',
      account_number: 'P-013',
      contact_person: 'Abebe Kebede',
      email: ''
    });
    assert.equal(parsed.company_name, 'Addis Textile Wholesalers');
    assert.equal(parsed.tin, '0045123890');
    assert.equal(parsed.account_number, 'P-013');
  });

  it('should validate credit PO with VAT, batch_number, expiry_date, selling_price, and buying_price', () => {
    const parsed = createPoSchema.body.parse({
      supplier_id: 's_1',
      status: 'ordered',
      payment_terms: 'credit',
      paid_amount: 500,
      due_date: '2026-12-15',
      include_vat: true,
      supplier_invoice_number: 'INV-900',
      items: [
        {
          variant_id: 'v_1',
          quantity_ordered: 10,
          batch_number: 'BATCH-2026-A',
          expiry_date: '2027-12-31',
          selling_price: 450,
          buying_price: 2500
        }
      ]
    });
    assert.equal(parsed.payment_terms, 'credit');
    assert.equal(parsed.include_vat, true);
    assert.equal(parsed.items[0].batch_number, 'BATCH-2026-A');
    assert.equal(parsed.items[0].buying_price, 2500);
  });

  it('should validate quickCreateProductSchema, createCustomerRequestSchema, and recordPoPaymentSchema', () => {
    const prod = quickCreateProductSchema.body.parse({
      name: 'Silk Evening Scarf',
      selling_price: 1200,
      min_stock_level: 5
    });
    assert.equal(prod.name, 'Silk Evening Scarf');

    const req = createCustomerRequestSchema.body.parse({
      item_name: 'Oud Royale 100ml'
    });
    assert.equal(req.item_name, 'Oud Royale 100ml');

    const pay = recordPoPaymentSchema.body.parse({
      amount: 1000
    });
    assert.equal(pay.amount, 1000);
  });
});

describe('POS Checkout Optional VAT Schema', () => {
  it('should accept include_vat: false and include_vat: true', () => {
    const noVat = checkoutSchema.body.parse({
      cart_items: [{ variant_id: 'v_1', quantity: 2 }],
      payment_method: 'cash',
      include_vat: false
    });
    assert.equal(noVat.include_vat, false);

    const withVat = checkoutSchema.body.parse({
      cart_items: [{ variant_id: 'v_1', quantity: 1 }],
      payment_method: 'card',
      include_vat: true
    });
    assert.equal(withVat.include_vat, true);
  });

  it('should validate createPoSchema with send_email and recipient_email', () => {
    const parsed = createPoSchema.body.parse({
      supplier_id: 's_1',
      status: 'ordered',
      payment_terms: 'cash',
      send_email: true,
      recipient_email: 'orders@supplier.et',
      items: [
        {
          variant_id: 'v_1',
          quantity_ordered: 5,
          batch_number: 'B-101',
          selling_price: 200,
          buying_price: 500
        }
      ]
    });
    assert.equal(parsed.send_email, true);
    assert.equal(parsed.recipient_email, 'orders@supplier.et');
  });
});

describe('Staff & Roles Access Control Schemas', () => {
  it('should validate createUserSchema, updateUserSchema, and resetPasswordSchema', () => {
    const created = createUserSchema.body.parse({
      username: 'sara_mgr',
      email: 'sara@hirbitcollection.com',
      password: 'Password123',
      full_name: 'Sara Tesfaye',
      role: 'store_person'
    });
    assert.equal(created.role, 'store_person');

    const updated = updateUserSchema.body.parse({
      full_name: 'Sara T.',
      role: 'admin',
      is_active: 1
    });
    assert.equal(updated.role, 'admin');

    const reset = resetPasswordSchema.body.parse({
      new_password: 'NewSecurePassword99'
    });
    assert.equal(reset.new_password, 'NewSecurePassword99');
  });
});

describe('Payment Channels & POS Reference Capture Schemas', () => {
  it('should validate createPaymentChannelSchema for directory and manual channels', () => {
    const dirChannel = createPaymentChannelSchema.body.parse({
      code: 'telebirr',
      name: 'Telebirr',
      short_name: 'Telebirr',
      kind: 'mobile_wallet',
      provider: 'Telebirr',
      account_or_merchant_number: '774411',
      ask_reference: true
    });
    assert.equal(dirChannel.name, 'Telebirr');
    assert.equal(dirChannel.account_or_merchant_number, '774411');

    const bankChannel = createPaymentChannelSchema.body.parse({
      code: 'abyssinia',
      name: 'Bank of Abyssinia',
      short_name: 'Abyssinia',
      kind: 'bank_account',
      provider: 'Abyssinia',
      account_or_merchant_number: '1234567890',
      ask_reference: true
    });
    assert.equal(bankChannel.short_name, 'Abyssinia');
    assert.equal(bankChannel.account_or_merchant_number, '1234567890');

    const manualChannel = createPaymentChannelSchema.body.parse({
      name: 'Sample CBE account',
      kind: 'bank_account',
      account_number: '1000123456789',
      ask_reference: true
    });
    assert.equal(manualChannel.account_number, '1000123456789');
  });

  it('should validate checkoutSchema with payment_channel_id and payment_reference', () => {
    const checkout = checkoutSchema.body.parse({
      cart_items: [{ variant_id: 'v_1', quantity: 1 }],
      payment_method: 'Commercial Bank of Ethiopia',
      payment_channel_id: 'ch_cbe',
      payment_reference: 'FT261130ABC123',
      include_vat: true
    });
    assert.equal(checkout.payment_channel_id, 'ch_cbe');
    assert.equal(checkout.payment_reference, 'FT261130ABC123');
  });
});

describe('Financial Reporting Canonical Helpers', () => {
  it('should round currency values cleanly to 2 decimal places', () => {
    assert.equal(roundCurrency(108.004), 108);
    assert.equal(roundCurrency(108.005), 108.01);
    assert.equal(roundCurrency('54.326'), 54.33);
    assert.equal(roundCurrency(null), 0);
  });

  it('should compute margin percentages accurately and return 0 when revenue <= 0', () => {
    assert.equal(computeMarginPercent(50, 100), 50);
    assert.equal(computeMarginPercent(36.75, 108), 34);
    assert.equal(computeMarginPercent(-10, 0), 0);
    assert.equal(computeMarginPercent(25, -5), 0);
  });

  it('should compute inclusive period days across presets and custom ranges in Africa/Addis_Ababa', () => {
    const fixedNow = new Date('2026-12-02T10:00:00Z');
    assert.equal(getInclusivePeriodDays('today', undefined, undefined, fixedNow), 1);
    assert.equal(getInclusivePeriodDays('yesterday', undefined, undefined, fixedNow), 1);
    assert.equal(getInclusivePeriodDays('7d', undefined, undefined, fixedNow), 7);
    assert.equal(getInclusivePeriodDays('30d', undefined, undefined, fixedNow), 30);
    assert.equal(getInclusivePeriodDays('month', undefined, undefined, fixedNow), 2);
    assert.equal(getInclusivePeriodDays('custom', '2026-11-20', '2026-11-26', fixedNow), 7);
  });

  it('should format all 24 hours in 12-hour store labels', () => {
    assert.equal(formatHourLabel12h(0), '12 AM');
    assert.equal(formatHourLabel12h(9), '9 AM');
    assert.equal(formatHourLabel12h(12), '12 PM');
    assert.equal(formatHourLabel12h(15), '3 PM');
    assert.equal(formatHourLabel12h(23), '11 PM');
  });

  it('should produce VAT-exclusive canonical line SQL expressions and status exclusions', () => {
    const sql = getCanonicalNetLineSql('s', 'si', 'pv', 'p');
    assert.match(sql.netRevenueExpr, /si\.total/);
    assert.match(sql.netRevenueExpr, /discount_amount/);
    assert.match(sql.netRevenueExpr, /refund_items/);
    assert.match(sql.netCostExpr, /cost_price/);
    assert.match(sql.validSaleFilter, /'cancelled'/);
    assert.match(sql.validSaleFilter, /'voided'/);
    assert.match(sql.validSaleFilter, /'refunded'/);
  });
});

describe('POS Cash Session Guardrail, Refunds & Replenishment Formulas', () => {
  it('should reject POS checkout with ConflictError (409) when no cash session is open', async () => {
    const mockRepo: any = {
      findExistingSaleByIdempotencyKey: () => null,
      getActiveCashSession: () => undefined
    };
    const posSvc = new PosService(mockRepo);

    await assert.rejects(
      () =>
        posSvc.processCheckout('u_sales_1', {
          cart_items: [{ variant_id: 'v_1', quantity: 1 }],
          payment_method: 'Cash',
          discount_amount: 0,
          discount_type: 'fixed',
          include_vat: false
        }),
      (err: any) => err instanceof ConflictError && err.statusCode === 409 && /No cash session/i.test(err.message)
    );
  });

  it('should compute partial refund VAT adjustment, net revenue, and historical COGS deterministically', () => {
    const withVatAndDiscount = computeCanonicalLineRefund({
      unitNetPrice: 100,
      unitCostAtSale: 60,
      lineSubtotalNet: 200,
      discountRatio: 0.1,
      vatRate: 0.15,
      refundedQty: 1
    });
    assert.equal(withVatAndDiscount.refundedNet, 90);
    assert.equal(withVatAndDiscount.refundedVat, 13.5);
    assert.equal(withVatAndDiscount.refundedGross, 103.5);
    assert.equal(withVatAndDiscount.returnedCogs, 60);

    const withoutVat = computeCanonicalLineRefund({
      unitNetPrice: 120,
      unitCostAtSale: 75,
      lineSubtotalNet: 240,
      discountRatio: 0,
      vatRate: 0,
      refundedQty: 2
    });
    assert.equal(withoutVat.refundedNet, 240);
    assert.equal(withoutVat.refundedVat, 0);
    assert.equal(withoutVat.refundedGross, 240);
    assert.equal(withoutVat.returnedCogs, 150);
  });

  it('should compute Purchases > What to order 60-day velocity, target cover (30 + lead time), and pack rounding', () => {
    const fastMover = computeReplenishmentMetrics({
      onHandUnits: 10,
      netUnitsSoldLast60Days: 60,
      leadTimeDays: 7,
      packSize: 10
    });
    assert.equal(fastMover.sellsPerDay, 1);
    assert.equal(fastMover.coverLeftDays, 10);
    assert.equal(fastMover.targetCoverDays, 37);
    assert.equal(fastMover.targetStockUnits, 37);
    assert.equal(fastMover.orderNeededUnits, 27);
    assert.equal(fastMover.orderPacks, 3);

    const noRecentSales = computeReplenishmentMetrics({
      onHandUnits: 2,
      netUnitsSoldLast60Days: 0,
      leadTimeDays: 5,
      packSize: 12
    });
    assert.equal(noRecentSales.sellsPerDay, 0);
    assert.equal(noRecentSales.coverLeftDays, null);
    assert.equal(noRecentSales.orderNeededUnits, 0);
    assert.equal(noRecentSales.orderPacks, 0);
  });

  it('should validate processRefundSchema and supplier lead_time_days schema', () => {
    const refund = processRefundSchema.body.parse({
      reason: 'Customer exchange',
      restock: true,
      items: [
        {
          sale_item_id: 'si_1',
          variant_id: 'v_1',
          quantity: 1,
          restock_item: 1
        }
      ]
    });
    assert.equal(refund.items[0].quantity, 1);
    assert.equal(refund.items[0].restock_item, 1);

    const supplier = createSupplierSchema.body.parse({
      company_name: 'Addis Wholesale Pharma',
      lead_time_days: 10
    });
    assert.equal(supplier.lead_time_days, 10);
  });

  it('should expose unified canonical active-sale filter across Sales History and Reports (Sales & P&L)', () => {
    const activeFilter = getCanonicalActiveSaleFilter('s');
    const netLineSql = getCanonicalNetLineSql('s', 'si', 'pv', 'p');
    assert.equal(netLineSql.validSaleFilter, activeFilter);
    assert.match(activeFilter, /NOT IN \('cancelled', 'voided', 'refunded'\)/);
    assert.match(activeFilter, /refunded_amount/);
    assert.match(activeFilter, /refund_items/);
  });

  it('should accept opening_cash_amount and closing_amount aliases on cash session schemas', () => {
    const opened = openCashSessionSchema.body.parse({ opening_cash_amount: 1000 });
    assert.equal(opened.opening_cash_amount, 1000);

    const closed = closeCashSessionSchema.body.parse({ closing_amount: 3000 });
    assert.equal(closed.closing_amount, 3000);
  });

  it('should enforce Cash Management route RBAC strictly for admin and sales (403 for store_person)', () => {
    const middleware = requireRole(['admin', 'sales']);

    let storePersonErr: any = null;
    middleware({ user: { id: 'u_sp', role: 'store_person' } } as any, {} as any, (err?: any) => {
      storePersonErr = err;
    });
    assert.ok(storePersonErr instanceof ForbiddenError);
    assert.equal(storePersonErr.statusCode, 403);

    let adminErr: any = null;
    middleware({ user: { id: 'u_ad', role: 'admin' } } as any, {} as any, (err?: any) => {
      adminErr = err;
    });
    assert.equal(adminErr, undefined);

    let salesErr: any = null;
    middleware({ user: { id: 'u_sl', role: 'sales' } } as any, {} as any, (err?: any) => {
      salesErr = err;
    });
    assert.equal(salesErr, undefined);
  });

  it('should classify Fast-Moving and Slow-Moving Stock consistently across 1d, 7d, and 30d periods', () => {
    const dayFast = classifyProductTurnover({
      netUnitsSold: 2,
      stockQuantity: 10,
      netRevenue: 500,
      inclusiveDays: 1
    });
    assert.equal(dayFast.classification, 'fast');
    assert.equal(dayFast.dailySalesVelocity, 2);
    assert.equal(dayFast.turnoverRate, Math.round((2 / 12) * 10000) / 10000);

    const weekSlow = classifyProductTurnover({
      netUnitsSold: 0,
      stockQuantity: 8,
      netRevenue: 0,
      inclusiveDays: 7
    });
    assert.equal(weekSlow.classification, 'slow');
    assert.equal(weekSlow.dailySalesVelocity, 0);
    assert.equal(weekSlow.turnoverRate, 0);

    const monthFast = classifyProductTurnover({
      netUnitsSold: 3,
      stockQuantity: 15,
      netRevenue: 1200,
      inclusiveDays: 30
    });
    assert.equal(monthFast.classification, 'fast');
    assert.equal(monthFast.dailySalesVelocity, 0.1);
  });
});
