import { db } from '../../database/connection.js';
import {
  STORE_TIMEZONE,
  getCanonicalNetLineSql,
  computeReplenishmentMetrics,
  roundCurrency
} from '../reports/reports.helpers.js';

export class SuppliersRepository {
  public getAll() {
    const suppliers = db.prepare(`
      SELECT
        s.*,
        COALESCE(s.is_active, 1) as is_active,
        (SELECT COUNT(*) FROM products p WHERE p.supplier_id = s.id) as product_count,
        COALESCE(po_stats.orders_count, 0) as orders_count,
        COALESCE(po_stats.total_spent, 0) as total_spent,
        COALESCE(po_stats.received_count, 0) as received_count,
        COALESCE(po_stats.in_full_count, 0) as in_full_count
      FROM suppliers s
      LEFT JOIN (
        SELECT
          po.supplier_id,
          COUNT(CASE WHEN po.status != 'cancelled' THEN 1 END) as orders_count,
          COALESCE(SUM(CASE WHEN po.status != 'cancelled' THEN po.total_cost ELSE 0 END), 0) as total_spent,
          COUNT(CASE WHEN po.status IN ('received', 'partial') THEN 1 END) as received_count,
          COUNT(CASE WHEN po.status = 'received' THEN 1 END) as in_full_count
        FROM purchase_orders po
        GROUP BY po.supplier_id
      ) po_stats ON po_stats.supplier_id = s.id
      ORDER BY s.company_name ASC
    `).all() as any[];

    return suppliers.map(s => {
      const receivedCount = Number(s.received_count || 0);
      const inFullCount = Number(s.in_full_count || 0);
      const deliveredInFullPercent = receivedCount > 0 ? Math.round((inFullCount / receivedCount) * 1000) / 10 : 100;
      return {
        ...s,
        is_active: Number(s.is_active ?? 1),
        lead_time_days: Number(s.lead_time_days ?? 7),
        balance_due: Math.round(Number(s.balance_due || 0) * 100) / 100,
        orders_count: Number(s.orders_count || 0),
        total_spent: Math.round(Number(s.total_spent || 0) * 100) / 100,
        delivered_in_full_percent: deliveredInFullPercent
      };
    });
  }

  public getById(id: string) {
    return db.prepare('SELECT *, COALESCE(is_active, 1) as is_active FROM suppliers WHERE id = ?').get(id) as any;
  }

  public create(data: {
    id: string;
    companyName: string;
    contactPerson?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    productsSupplied?: string | null;
    tin?: string | null;
    accountNumber?: string | null;
    leadTimeDays?: number;
  }) {
    db.prepare(`
      INSERT INTO suppliers (id, company_name, contact_person, phone, email, address, products_supplied, tin, account_number, lead_time_days, is_active, balance_due)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0.0)
    `).run(
      data.id,
      data.companyName,
      data.contactPerson || null,
      data.phone || null,
      data.email || null,
      data.address || null,
      data.productsSupplied || null,
      data.tin || null,
      data.accountNumber || null,
      data.leadTimeDays !== undefined ? Number(data.leadTimeDays) : 7
    );
    return this.getById(data.id);
  }

  public update(id: string, data: any) {
    const existing = this.getById(id);
    if (!existing) return undefined;

    const nextActive = data.is_active !== undefined
      ? (typeof data.is_active === 'boolean' ? (data.is_active ? 1 : 0) : Number(data.is_active))
      : Number(existing.is_active ?? 1);

    db.prepare(`
      UPDATE suppliers SET
        company_name = ?,
        contact_person = ?,
        phone = ?,
        email = ?,
        address = ?,
        products_supplied = ?,
        tin = ?,
        account_number = ?,
        lead_time_days = ?,
        is_active = ?,
        balance_due = ?
      WHERE id = ?
    `).run(
      data.company_name !== undefined ? data.company_name : existing.company_name,
      data.contact_person !== undefined ? (data.contact_person || null) : existing.contact_person,
      data.phone !== undefined ? (data.phone || null) : existing.phone,
      data.email !== undefined ? (data.email || null) : existing.email,
      data.address !== undefined ? (data.address || null) : existing.address,
      data.products_supplied !== undefined ? (data.products_supplied || null) : existing.products_supplied,
      data.tin !== undefined ? (data.tin || null) : existing.tin,
      data.account_number !== undefined ? (data.account_number || null) : existing.account_number,
      data.lead_time_days !== undefined ? Number(data.lead_time_days) : Number(existing.lead_time_days ?? 7),
      nextActive,
      data.balance_due !== undefined ? Number(data.balance_due) : Number(existing.balance_due || 0),
      id
    );
    return this.getById(id);
  }

  public recalculateSupplierBalance(supplierId: string): void {
    const row = db.prepare(`
      SELECT COALESCE(SUM(GREATEST(0, total_cost - COALESCE(paid_amount, 0))), 0) as owed
      FROM purchase_orders
      WHERE supplier_id = ?
        AND payment_terms = 'credit'
        AND status != 'cancelled'
    `).get(supplierId) as any;

    const owed = Math.round(Number(row?.owed || 0) * 100) / 100;
    db.prepare('UPDATE suppliers SET balance_due = ? WHERE id = ?').run(owed, supplierId);
  }

  public getAllPurchaseOrders() {
    const orders = db.prepare(`
      SELECT po.*, s.company_name as supplier_name, s.email as supplier_email, u.full_name as created_by_name,
        (SELECT COUNT(*) FROM purchase_order_items poi WHERE poi.po_id = po.id) as item_count
      FROM purchase_orders po
      JOIN suppliers s ON po.supplier_id = s.id
      LEFT JOIN profiles u ON po.created_by_id = u.id
      ORDER BY po.created_at DESC
    `).all() as any[];

    const itemsRows = db.prepare(`
      SELECT poi.*, p.name as product_name, pv.sku as variant_sku, pv.size, pv.color
      FROM purchase_order_items poi
      LEFT JOIN product_variants pv ON poi.variant_id = pv.id
      LEFT JOIN products p ON pv.product_id = p.id
    `).all() as any[];

    const itemsByPo = new Map<string, any[]>();
    for (const row of itemsRows) {
      const list = itemsByPo.get(row.po_id) || [];
      list.push(row);
      itemsByPo.set(row.po_id, list);
    }

    return orders.map(o => ({
      ...o,
      status: o.status === 'pending' ? 'ordered' : o.status,
      total_cost: Number(o.total_cost || 0),
      subtotal: Number(o.subtotal ?? o.total_cost ?? 0),
      vat_amount: Number(o.vat_amount || 0),
      paid_amount: Number(o.paid_amount || 0),
      include_vat: Number(o.include_vat || 0),
      payment_terms: o.payment_terms || 'cash',
      items: itemsByPo.get(o.id) || []
    }));
  }

  public getPurchaseOrderById(id: string) {
    const po = db.prepare(`
      SELECT po.*, s.company_name as supplier_name, s.email as supplier_email, s.account_number as supplier_account_number
      FROM purchase_orders po
      LEFT JOIN suppliers s ON po.supplier_id = s.id
      WHERE po.id = ?
    `).get(id) as any;
    if (!po) return undefined;
    return {
      ...po,
      status: po.status === 'pending' ? 'ordered' : po.status,
      total_cost: Number(po.total_cost || 0),
      subtotal: Number(po.subtotal ?? po.total_cost ?? 0),
      vat_amount: Number(po.vat_amount || 0),
      paid_amount: Number(po.paid_amount || 0),
      include_vat: Number(po.include_vat || 0),
      email_sent: Number(po.email_sent || 0),
      payment_terms: po.payment_terms || 'cash'
    };
  }

  public getPurchaseOrderItems(poId: string) {
    return db.prepare(`
      SELECT poi.*, p.name as product_name, pv.sku as variant_sku, pv.size, pv.color
      FROM purchase_order_items poi
      LEFT JOIN product_variants pv ON poi.variant_id = pv.id
      LEFT JOIN products p ON pv.product_id = p.id
      WHERE poi.po_id = ?
    `).all(poId) as any[];
  }

  public markPoEmailSent(poId: string, recipient: string) {
    db.prepare(`
      UPDATE purchase_orders
      SET email_sent = 1, email_sent_at = NOW(), email_recipient = ?
      WHERE id = ?
    `).run(recipient, poId);
    return this.getPurchaseOrderById(poId);
  }

  public getWhatToOrder() {
    const storeTodayExpr = `(CURRENT_TIMESTAMP AT TIME ZONE '${STORE_TIMEZONE}')::date`;
    const localSaleDateExpr = `(s.created_at AT TIME ZONE '${STORE_TIMEZONE}')::date`;
    const { netQtyExpr, validSaleFilter } = getCanonicalNetLineSql('s', 'si', 'pv2', 'p2');

    const rows = db.prepare(`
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
          ), 0) as on_hand,
          MIN(pv.id) as default_variant_id,
          MIN(pv.sku) as sku
        FROM product_variants pv
        LEFT JOIN inventory inv ON inv.variant_id = pv.id
        GROUP BY pv.product_id
      ),
      sales_60d AS (
        SELECT
          pv2.product_id,
          COALESCE(SUM(${netQtyExpr}), 0) as net_units_sold_60d
        FROM sale_items si
        JOIN sales s ON si.sale_id = s.id
        JOIN product_variants pv2 ON si.variant_id = pv2.id
        JOIN products p2 ON pv2.product_id = p2.id
        WHERE ${localSaleDateExpr} >= (${storeTodayExpr} - INTERVAL '59 days')::date
          AND ${validSaleFilter}
        GROUP BY pv2.product_id
      ),
      latest_po_supplier AS (
        SELECT DISTINCT ON (pv3.product_id)
          pv3.product_id,
          sup3.id as supplier_id,
          sup3.company_name as supplier_name,
          COALESCE(sup3.lead_time_days, 7) as lead_time_days
        FROM purchase_order_items poi
        JOIN purchase_orders po ON poi.po_id = po.id
        JOIN suppliers sup3 ON po.supplier_id = sup3.id
        JOIN product_variants pv3 ON poi.variant_id = pv3.id
        WHERE po.status != 'cancelled'
        ORDER BY pv3.product_id, po.created_at DESC
      )
      SELECT
        p.id as product_id,
        p.name as product_name,
        COALESCE(p.min_stock_level, 5) as low_stock_limit,
        COALESCE(p.selling_price, 0) as selling_price,
        COALESCE(p.purchase_price, 0) as purchase_price,
        GREATEST(1, COALESCE(p.pack_size, 1)) as pack_size,
        COALESCE(NULLIF(TRIM(p.pack_unit), ''), 'units') as pack_unit,
        COALESCE(us.on_hand, 0) as on_hand,
        us.default_variant_id,
        us.sku,
        COALESCE(s60.net_units_sold_60d, 0) as net_units_sold_60d,
        COALESCE(sup.id, lps.supplier_id) as supplier_id,
        COALESCE(sup.company_name, lps.supplier_name) as supplier_name,
        COALESCE(sup.lead_time_days, lps.lead_time_days, 7) as lead_time_days
      FROM products p
      LEFT JOIN usable_stock us ON us.product_id = p.id
      LEFT JOIN sales_60d s60 ON s60.product_id = p.id
      LEFT JOIN suppliers sup ON p.supplier_id = sup.id
      LEFT JOIN latest_po_supplier lps ON lps.product_id = p.id
      WHERE p.status = 'active'
      ORDER BY p.name ASC
    `).all() as any[];

    const low_stock_products = rows
      .map(r => {
        const onHand = Number(r.on_hand || 0);
        const lowStockLimit = Math.max(0, Number(r.low_stock_limit ?? 5));
        const netSold60d = Math.max(0, Number(r.net_units_sold_60d || 0));
        const leadTimeDays = Math.max(0, Number(r.lead_time_days ?? 7));
        const packSize = Math.max(1, Number(r.pack_size || 1));
        const packUnit = String(r.pack_unit || 'units');

        const metrics = computeReplenishmentMetrics({
          onHandUnits: onHand,
          netUnitsSoldLast60Days: netSold60d,
          leadTimeDays,
          packSize
        });

        let status: 'out_of_stock' | 'critical' | 'getting_low' = 'getting_low';
        if (onHand <= 0) {
          status = 'out_of_stock';
        } else if (metrics.coverLeftDays !== null && metrics.coverLeftDays <= leadTimeDays) {
          status = 'critical';
        }

        return {
          product_id: r.product_id,
          product_name: r.product_name,
          default_variant_id: r.default_variant_id,
          sku: r.sku,
          on_hand: onHand,
          low_stock_limit: lowStockLimit,
          sold_60d: netSold60d,
          sells_per_day: metrics.sellsPerDay,
          cover_left_days: metrics.coverLeftDays,
          target_cover_days: metrics.targetCoverDays,
          target_stock_units: metrics.targetStockUnits,
          lead_time_days: leadTimeDays,
          supplier_id: r.supplier_id || null,
          supplier_name: r.supplier_name || null,
          pack_size: packSize,
          pack_unit: packUnit,
          order_needed_units: metrics.orderNeededUnits,
          order_packs: metrics.orderPacks,
          suggested_order: metrics.orderNeededUnits,
          status,
          selling_price: roundCurrency(r.selling_price),
          purchase_price: roundCurrency(r.purchase_price)
        };
      })
      .filter(item => item.order_needed_units > 0 || item.on_hand <= item.low_stock_limit)
      .sort((a, b) => {
        if (a.on_hand <= 0 && b.on_hand > 0) return -1;
        if (b.on_hand <= 0 && a.on_hand > 0) return 1;
        const aCover = a.cover_left_days ?? 999999;
        const bCover = b.cover_left_days ?? 999999;
        if (aCover !== bCover) return aCover - bCover;
        if (b.order_needed_units !== a.order_needed_units) return b.order_needed_units - a.order_needed_units;
        return a.product_name.localeCompare(b.product_name);
      });

    const customer_requests = db.prepare(`
      SELECT * FROM customer_requests
      WHERE status = 'pending'
      ORDER BY request_count DESC, created_at DESC
    `).all() as any[];

    return {
      low_stock_products,
      customer_requests: customer_requests.map(cr => ({
        ...cr,
        request_count: Number(cr.request_count || 1)
      }))
    };
  }

  public getWhoIOwe() {
    const rows = db.prepare(`
      SELECT
        s.id as supplier_id,
        s.company_name as supplier_name,
        COUNT(po.id) as purchases_count,
        COALESCE(SUM(po.total_cost), 0) as billed,
        COALESCE(SUM(COALESCE(po.paid_amount, 0)), 0) as paid,
        COALESCE(SUM(GREATEST(0, po.total_cost - COALESCE(po.paid_amount, 0))), 0) as still_owed,
        COALESCE(SUM(
          CASE
            WHEN po.due_date IS NOT NULL AND po.due_date < CURRENT_DATE
            THEN GREATEST(0, po.total_cost - COALESCE(po.paid_amount, 0))
            ELSE 0
          END
        ), 0) as overdue_amount,
        MIN(
          CASE
            WHEN GREATEST(0, po.total_cost - COALESCE(po.paid_amount, 0)) > 0
            THEN po.due_date
            ELSE NULL
          END
        ) as earliest_due_date
      FROM purchase_orders po
      JOIN suppliers s ON po.supplier_id = s.id
      WHERE po.payment_terms = 'credit'
        AND po.status != 'cancelled'
      GROUP BY s.id, s.company_name
      HAVING COALESCE(SUM(GREATEST(0, po.total_cost - COALESCE(po.paid_amount, 0))), 0) > 0
      ORDER BY overdue_amount DESC, still_owed DESC
    `).all() as any[];

    const suppliers = rows.map(r => ({
      supplier_id: r.supplier_id,
      supplier_name: r.supplier_name,
      purchases_count: Number(r.purchases_count || 0),
      billed: Math.round(Number(r.billed || 0) * 100) / 100,
      paid: Math.round(Number(r.paid || 0) * 100) / 100,
      still_owed: Math.round(Number(r.still_owed || 0) * 100) / 100,
      overdue_amount: Math.round(Number(r.overdue_amount || 0) * 100) / 100,
      earliest_due_date: r.earliest_due_date || null
    }));

    const you_owe_total = Math.round(suppliers.reduce((sum, s) => sum + s.still_owed, 0) * 100) / 100;
    const past_due_total = Math.round(suppliers.reduce((sum, s) => sum + s.overdue_amount, 0) * 100) / 100;

    return {
      you_owe_total,
      past_due_total,
      suppliers
    };
  }

  public createOrIncrementCustomerRequest(id: string, itemName: string, notes: string | null, userId: string) {
    const existing = db.prepare(`
      SELECT * FROM customer_requests
      WHERE LOWER(item_name) = LOWER(?) AND status = 'pending'
      LIMIT 1
    `).get(itemName.trim()) as any;

    if (existing) {
      db.prepare(`
        UPDATE customer_requests
        SET request_count = request_count + 1,
            notes = COALESCE(?, notes),
            updated_at = NOW()
        WHERE id = ?
      `).run(notes || null, existing.id);
      return db.prepare('SELECT * FROM customer_requests WHERE id = ?').get(existing.id);
    }

    db.prepare(`
      INSERT INTO customer_requests (id, item_name, notes, request_count, status, requested_by_id)
      VALUES (?, ?, ?, 1, 'pending', ?)
    `).run(id, itemName.trim(), notes || null, userId);
    return db.prepare('SELECT * FROM customer_requests WHERE id = ?').get(id);
  }

  public resolveCustomerRequest(id: string, status: 'stocked' | 'dismissed', userId: string) {
    const existing = db.prepare('SELECT * FROM customer_requests WHERE id = ?').get(id) as any;
    if (!existing) return undefined;
    db.prepare(`
      UPDATE customer_requests
      SET status = ?, resolved_by_id = ?, resolved_at = NOW(), updated_at = NOW()
      WHERE id = ?
    `).run(status, userId, id);
    return db.prepare('SELECT * FROM customer_requests WHERE id = ?').get(id);
  }

  public executeTransaction<T>(fn: () => T): T {
    const tx = db.transaction(fn);
    return tx();
  }
}

export const suppliersRepository = new SuppliersRepository();
