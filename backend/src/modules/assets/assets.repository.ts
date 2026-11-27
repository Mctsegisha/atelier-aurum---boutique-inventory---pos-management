import { db } from '../../database/connection.js';

export interface StoreAssetRecord {
  id: string;
  asset_tag: string;
  name: string;
  category: string;
  serial_number?: string | null;
  purchase_date?: string | null;
  purchase_cost: number;
  current_value?: number | null;
  condition: string;
  location?: string | null;
  assigned_to?: string | null;
  notes?: string | null;
  status: string;
  registered_by_id?: string | null;
  registered_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export class AssetsRepository {
  public getAll(filters?: { category?: string; status?: string; search?: string }): StoreAssetRecord[] {
    let sql = `
      SELECT a.*, u.full_name as registered_by_name
      FROM store_assets a
      LEFT JOIN profiles u ON a.registered_by_id = u.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (filters?.category && filters.category !== 'all') {
      sql += ` AND a.category = ?`;
      params.push(filters.category);
    }

    if (filters?.status && filters.status !== 'all') {
      sql += ` AND a.status = ?`;
      params.push(filters.status);
    }

    if (filters?.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      sql += ` AND (LOWER(a.name) LIKE ? OR LOWER(a.asset_tag) LIKE ? OR LOWER(COALESCE(a.serial_number, '')) LIKE ? OR LOWER(COALESCE(a.location, '')) LIKE ?)`;
      params.push(q, q, q, q);
    }

    sql += ` ORDER BY a.created_at DESC`;
    return db.prepare(sql).all(...params) as StoreAssetRecord[];
  }

  public getById(id: string): StoreAssetRecord | undefined {
    return db.prepare(`
      SELECT a.*, u.full_name as registered_by_name
      FROM store_assets a
      LEFT JOIN profiles u ON a.registered_by_id = u.id
      WHERE a.id = ?
    `).get(id) as StoreAssetRecord | undefined;
  }

  public getByTag(tag: string): StoreAssetRecord | undefined {
    return db.prepare(`SELECT * FROM store_assets WHERE LOWER(asset_tag) = LOWER(?)`).get(tag) as StoreAssetRecord | undefined;
  }

  public create(data: {
    id: string;
    asset_tag: string;
    name: string;
    category: string;
    serial_number?: string | null;
    purchase_date?: string | null;
    purchase_cost: number;
    current_value?: number | null;
    condition: string;
    location?: string | null;
    assigned_to?: string | null;
    notes?: string | null;
    status: string;
    registered_by_id: string;
  }): StoreAssetRecord {
    db.prepare(`
      INSERT INTO store_assets (
        id, asset_tag, name, category, serial_number, purchase_date,
        purchase_cost, current_value, condition, location, assigned_to,
        notes, status, registered_by_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      data.id,
      data.asset_tag,
      data.name,
      data.category,
      data.serial_number || null,
      data.purchase_date || null,
      data.purchase_cost,
      data.current_value ?? data.purchase_cost,
      data.condition,
      data.location || null,
      data.assigned_to || null,
      data.notes || null,
      data.status,
      data.registered_by_id
    );
    return this.getById(data.id)!;
  }

  public update(id: string, data: Partial<StoreAssetRecord>): StoreAssetRecord | undefined {
    db.prepare(`
      UPDATE store_assets SET
        asset_tag = COALESCE(?, asset_tag),
        name = COALESCE(?, name),
        category = COALESCE(?, category),
        serial_number = COALESCE(?, serial_number),
        purchase_date = COALESCE(?, purchase_date),
        purchase_cost = COALESCE(?, purchase_cost),
        current_value = COALESCE(?, current_value),
        condition = COALESCE(?, condition),
        location = COALESCE(?, location),
        assigned_to = COALESCE(?, assigned_to),
        notes = COALESCE(?, notes),
        status = COALESCE(?, status),
        updated_at = NOW()
      WHERE id = ?
    `).run(
      data.asset_tag ?? null,
      data.name ?? null,
      data.category ?? null,
      data.serial_number ?? null,
      data.purchase_date ?? null,
      data.purchase_cost !== undefined ? Number(data.purchase_cost) : null,
      data.current_value !== undefined && data.current_value !== null ? Number(data.current_value) : null,
      data.condition ?? null,
      data.location ?? null,
      data.assigned_to ?? null,
      data.notes ?? null,
      data.status ?? null,
      id
    );
    return this.getById(id);
  }

  public delete(id: string): void {
    db.prepare('DELETE FROM store_assets WHERE id = ?').run(id);
  }
}

export const assetsRepository = new AssetsRepository();
