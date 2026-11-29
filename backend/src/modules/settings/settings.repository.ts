import { db } from '../../database/connection.js';

export type BackupRange = 'daily' | 'weekly' | 'monthly' | 'custom' | 'all';

const RESTORABLE_TABLES_IN_ORDER = [
  'business_settings',
  'categories',
  'subcategories',
  'brands',
  'suppliers',
  'products',
  'product_variants',
  'inventory',
  'customers',
  'expense_categories',
  'expenses',
  'purchase_orders',
  'purchase_order_items',
  'sales',
  'sale_items',
  'payments',
  'refunds',
  'refund_items',
  'inventory_movements',
  'store_assets'
] as const;

export class SettingsRepository {
  public get() {
    const row = db.prepare('SELECT * FROM business_settings ORDER BY id ASC LIMIT 1').get() as any;
    if (!row) {
      return {
        id: 'cfg_default',
        business_name: 'Hirbit Collection',
        tagline: 'Retail Inventory & Quality Goods',
        phone: '',
        email: '',
        address: '',
        currency_code: 'ETB',
        currency_symbol: 'ETB',
        tax_rate: 0.15,
        low_stock_threshold: 5,
        receipt_header: '',
        receipt_footer: '',
        allow_negative_inventory: 0,
        return_policy_days: 14
      };
    }
    return row;
  }

  public update(body: any) {
    const existing = db.prepare('SELECT * FROM business_settings ORDER BY id ASC LIMIT 1').get() as any;

    const toBoolFlag = (val: unknown, fallback: number): number => {
      if (val === undefined || val === null) return fallback;
      if (typeof val === 'boolean') return val ? 1 : 0;
      if (typeof val === 'number') return val ? 1 : 0;
      if (typeof val === 'string') return val === 'true' || val === '1' ? 1 : 0;
      return fallback;
    };

    const next = {
      id: existing?.id || 'cfg_default',
      business_name: body.business_name !== undefined ? String(body.business_name).trim() : (existing?.business_name || 'Hirbit Collection'),
      tagline: body.tagline !== undefined ? (body.tagline ?? '') : (existing?.tagline ?? ''),
      phone: body.phone !== undefined ? (body.phone ?? '') : (existing?.phone ?? ''),
      email: body.email !== undefined ? (body.email ?? '') : (existing?.email ?? ''),
      address: body.address !== undefined ? (body.address ?? '') : (existing?.address ?? ''),
      currency_code: body.currency_code !== undefined ? String(body.currency_code) : (existing?.currency_code || 'ETB'),
      currency_symbol: body.currency_symbol !== undefined ? String(body.currency_symbol) : (existing?.currency_symbol || 'ETB'),
      tax_rate: body.tax_rate !== undefined ? Number(body.tax_rate) : Number(existing?.tax_rate ?? 0.15),
      low_stock_threshold: body.low_stock_threshold !== undefined ? Number(body.low_stock_threshold) : Number(existing?.low_stock_threshold ?? 5),
      receipt_header: body.receipt_header !== undefined ? (body.receipt_header ?? '') : (existing?.receipt_header ?? ''),
      receipt_footer: body.receipt_footer !== undefined ? (body.receipt_footer ?? '') : (existing?.receipt_footer ?? ''),
      allow_negative_inventory: toBoolFlag(body.allow_negative_inventory, Number(existing?.allow_negative_inventory ?? 0)),
      return_policy_days: body.return_policy_days !== undefined ? Number(body.return_policy_days) : Number(existing?.return_policy_days ?? 14)
    };

    if (!existing) {
      db.prepare(`
        INSERT INTO business_settings (
          id, business_name, tagline, phone, email, address,
          currency_code, currency_symbol, tax_rate, low_stock_threshold,
          receipt_header, receipt_footer, allow_negative_inventory, return_policy_days
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        next.id,
        next.business_name,
        next.tagline,
        next.phone,
        next.email,
        next.address,
        next.currency_code,
        next.currency_symbol,
        next.tax_rate,
        next.low_stock_threshold,
        next.receipt_header,
        next.receipt_footer,
        next.allow_negative_inventory,
        next.return_policy_days
      );
    } else {
      db.prepare(`
        UPDATE business_settings SET
          business_name = ?,
          tagline = ?,
          phone = ?,
          email = ?,
          address = ?,
          currency_code = ?,
          currency_symbol = ?,
          tax_rate = ?,
          low_stock_threshold = ?,
          receipt_header = ?,
          receipt_footer = ?,
          allow_negative_inventory = ?,
          return_policy_days = ?
        WHERE id = ?
      `).run(
        next.business_name,
        next.tagline,
        next.phone,
        next.email,
        next.address,
        next.currency_code,
        next.currency_symbol,
        next.tax_rate,
        next.low_stock_threshold,
        next.receipt_header,
        next.receipt_footer,
        next.allow_negative_inventory,
        next.return_policy_days,
        next.id
      );
    }

    return this.get();
  }

  private buildDateRangeClause(column: string, range: BackupRange, startDate?: string, endDate?: string): { sql: string; params: any[] } {
    if (range === 'all') {
      return { sql: '1=1', params: [] };
    }
    if (range === 'daily') {
      return { sql: `${column} >= CURRENT_DATE`, params: [] };
    }
    if (range === 'weekly') {
      return { sql: `${column} >= NOW() - INTERVAL '7 days'`, params: [] };
    }
    if (range === 'monthly') {
      return { sql: `${column} >= NOW() - INTERVAL '30 days'`, params: [] };
    }
    // custom
    const clauses: string[] = [];
    const params: any[] = [];
    if (startDate) {
      clauses.push(`${column} >= ?::date`);
      params.push(startDate);
    }
    if (endDate) {
      clauses.push(`${column} < (?::date + INTERVAL '1 day')`);
      params.push(endDate);
    }
    return {
      sql: clauses.length > 0 ? clauses.join(' AND ') : '1=1',
      params
    };
  }

  public exportBackup(range: BackupRange, startDate?: string, endDate?: string) {
    const salesClause = this.buildDateRangeClause('created_at', range, startDate, endDate);
    const poClause = this.buildDateRangeClause('created_at', range, startDate, endDate);
    const movClause = this.buildDateRangeClause('created_at', range, startDate, endDate);
    const expClause = this.buildDateRangeClause('COALESCE(expense_date::timestamptz, created_at)', range, startDate, endDate);
    const auditClause = this.buildDateRangeClause('created_at', range, startDate, endDate);

    const sales = db.prepare(`SELECT * FROM sales WHERE ${salesClause.sql} ORDER BY created_at DESC`).all(...salesClause.params) as any[];
    const saleIds = sales.map(s => s.id);

    const saleItems = saleIds.length > 0
      ? db.prepare(`SELECT * FROM sale_items WHERE sale_id IN (${saleIds.map(() => '?').join(',')})`).all(...saleIds)
      : [];
    const payments = saleIds.length > 0
      ? db.prepare(`SELECT * FROM payments WHERE sale_id IN (${saleIds.map(() => '?').join(',')})`).all(...saleIds)
      : [];
    const refunds = saleIds.length > 0
      ? db.prepare(`SELECT * FROM refunds WHERE sale_id IN (${saleIds.map(() => '?').join(',')})`).all(...saleIds) as any[]
      : [];
    const refundIds = refunds.map(r => r.id);
    const refundItems = refundIds.length > 0
      ? db.prepare(`SELECT * FROM refund_items WHERE refund_id IN (${refundIds.map(() => '?').join(',')})`).all(...refundIds)
      : [];

    const purchaseOrders = db.prepare(`SELECT * FROM purchase_orders WHERE ${poClause.sql} ORDER BY created_at DESC`).all(...poClause.params) as any[];
    const poIds = purchaseOrders.map(p => p.id);
    const purchaseOrderItems = poIds.length > 0
      ? db.prepare(`SELECT * FROM purchase_order_items WHERE po_id IN (${poIds.map(() => '?').join(',')})`).all(...poIds)
      : [];

    const data: Record<string, any[]> = {
      business_settings: db.prepare('SELECT * FROM business_settings').all(),
      categories: db.prepare('SELECT * FROM categories').all(),
      subcategories: db.prepare('SELECT * FROM subcategories').all(),
      brands: db.prepare('SELECT * FROM brands').all(),
      suppliers: db.prepare('SELECT * FROM suppliers').all(),
      products: db.prepare('SELECT * FROM products').all(),
      product_variants: db.prepare('SELECT * FROM product_variants').all(),
      inventory: db.prepare('SELECT * FROM inventory').all(),
      customers: db.prepare('SELECT * FROM customers').all(),
      expense_categories: db.prepare('SELECT * FROM expense_categories').all(),
      expenses: db.prepare(`SELECT * FROM expenses WHERE ${expClause.sql} ORDER BY created_at DESC`).all(...expClause.params),
      purchase_orders: purchaseOrders,
      purchase_order_items: purchaseOrderItems,
      sales,
      sale_items: saleItems,
      payments,
      refunds,
      refund_items: refundItems,
      inventory_movements: db.prepare(`SELECT * FROM inventory_movements WHERE ${movClause.sql} ORDER BY created_at DESC`).all(...movClause.params),
      store_assets: db.prepare('SELECT * FROM store_assets').all(),
      audit_logs: db.prepare(`SELECT * FROM audit_logs WHERE ${auditClause.sql} ORDER BY created_at DESC`).all(...auditClause.params)
    };

    const counts: Record<string, number> = {};
    for (const [table, rows] of Object.entries(data)) {
      counts[table] = rows.length;
    }

    return {
      version: '1.0',
      store_name: 'Hirbit Collection',
      exported_at: new Date().toISOString(),
      range,
      start_date: startDate || null,
      end_date: endDate || null,
      counts,
      data
    };
  }

  public restoreBackup(backupData: Record<string, any[]>) {
    const tableCounts: Record<string, number> = {};
    let totalRowsRestored = 0;

    const tx = db.transaction(() => {
      for (const tableName of RESTORABLE_TABLES_IN_ORDER) {
        const rows = backupData[tableName];
        if (!Array.isArray(rows) || rows.length === 0) continue;

        const colRows = db.prepare(`
          SELECT column_name
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = ?
        `).all(tableName) as Array<{ column_name: string }>;

        const allowedColumns = new Set(colRows.map(c => c.column_name));
        if (allowedColumns.size === 0) continue;

        let restoredForTable = 0;

        for (const row of rows) {
          if (!row || typeof row !== 'object') continue;

          const cols = Object.keys(row).filter(k => allowedColumns.has(k) && /^[a-z_][a-z0-9_]*$/i.test(k));
          if (cols.length === 0 || !cols.includes('id')) continue;

          const placeholders = cols.map(() => '?').join(', ');
          const updateCols = cols.filter(c => c !== 'id');
          const conflictClause = updateCols.length > 0
            ? `ON CONFLICT (id) DO UPDATE SET ${updateCols.map(c => `${c} = EXCLUDED.${c}`).join(', ')}`
            : `ON CONFLICT (id) DO NOTHING`;

          const values = cols.map(c => {
            const v = row[c];
            if (v !== null && typeof v === 'object') {
              return JSON.stringify(v);
            }
            return v === undefined ? null : v;
          });

          db.prepare(`
            INSERT INTO ${tableName} (${cols.join(', ')})
            VALUES (${placeholders})
            ${conflictClause}
          `).run(...values);

          restoredForTable++;
          totalRowsRestored++;
        }

        tableCounts[tableName] = restoredForTable;
      }
    });

    tx();

    return {
      restored_tables: Object.keys(tableCounts).length,
      total_rows_restored: totalRowsRestored,
      table_counts: tableCounts
    };
  }

  public getPaymentChannels(activeOnly = false) {
    const sql = activeOnly
      ? 'SELECT * FROM payment_channels WHERE is_active = 1 ORDER BY sort_order ASC, name ASC'
      : 'SELECT * FROM payment_channels ORDER BY is_active DESC, sort_order ASC, name ASC';
    return db.prepare(sql).all();
  }

  public getPaymentChannelById(id: string) {
    return db.prepare('SELECT * FROM payment_channels WHERE id = ?').get(id) as any;
  }

  public getPaymentChannelByCode(code: string) {
    return db.prepare('SELECT * FROM payment_channels WHERE LOWER(code) = LOWER(?)').get(code) as any;
  }

  public createOrReactivatePaymentChannel(data: {
    id: string;
    code: string;
    name: string;
    kind: string;
    provider?: string | null;
    account_number?: string | null;
    ask_reference: number;
  }) {
    const existing = this.getPaymentChannelByCode(data.code);
    if (existing) {
      db.prepare(`
        UPDATE payment_channels
        SET name = ?,
            kind = ?,
            provider = COALESCE(?, provider),
            account_number = COALESCE(?, account_number),
            ask_reference = ?,
            is_active = 1,
            updated_at = NOW()
        WHERE id = ?
      `).run(
        data.name,
        data.kind,
        data.provider || null,
        data.account_number || null,
        data.ask_reference,
        existing.id
      );
      return this.getPaymentChannelById(existing.id);
    }

    db.prepare(`
      INSERT INTO payment_channels (id, code, name, kind, provider, account_number, ask_reference, is_default, is_active, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, 50)
    `).run(
      data.id,
      data.code,
      data.name,
      data.kind,
      data.provider || null,
      data.account_number || null,
      data.ask_reference
    );
    return this.getPaymentChannelById(data.id);
  }

  public setPaymentChannelActive(id: string, isActive: number) {
    db.prepare('UPDATE payment_channels SET is_active = ?, updated_at = NOW() WHERE id = ?').run(isActive, id);
    return this.getPaymentChannelById(id);
  }
}

export const settingsRepository = new SettingsRepository();
