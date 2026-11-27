import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAssetSchema, updateAssetSchema } from '../src/modules/assets/assets.schemas.js';
import { createPoSchema, sendPoEmailSchema } from '../src/modules/suppliers/suppliers.schemas.js';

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
