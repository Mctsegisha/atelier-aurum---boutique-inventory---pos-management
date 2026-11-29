import { db } from '../../database/connection.js';

export class UsersRepository {
  public getAll() {
    return db.prepare(`
      SELECT id, username, email, full_name, role, is_active, phone, avatar_url, created_at, updated_at
      FROM profiles
      ORDER BY created_at ASC
    `).all();
  }

  public findById(id: string) {
    return db.prepare('SELECT * FROM profiles WHERE id = ?').get(id) as any;
  }

  public countActiveAdmins(): number {
    const row = db.prepare(`
      SELECT COUNT(*) as count FROM profiles WHERE role = 'admin' AND is_active = 1
    `).get() as any;
    return Number(row?.count || 0);
  }

  public hasHistoricalReferences(userId: string): boolean {
    const checks = [
      'SELECT 1 FROM sales WHERE cashier_id = ? LIMIT 1',
      'SELECT 1 FROM purchase_orders WHERE created_by_id = ? LIMIT 1',
      'SELECT 1 FROM expenses WHERE recorded_by_id = ? LIMIT 1',
      'SELECT 1 FROM inventory_movements WHERE user_id = ? LIMIT 1',
      'SELECT 1 FROM store_assets WHERE registered_by_id = ? LIMIT 1',
      'SELECT 1 FROM audit_logs WHERE user_id = ? LIMIT 1'
    ];
    for (const sql of checks) {
      const hit = db.prepare(sql).get(userId);
      if (hit) return true;
    }
    return false;
  }

  public create(data: {
    id: string;
    username: string;
    email: string;
    passwordHash: string;
    fullName: string;
    role: string;
    phone?: string | null;
    avatarUrl?: string | null;
  }) {
    db.prepare(`
      INSERT INTO profiles (id, username, email, password_hash, full_name, role, is_active, token_version, phone, avatar_url)
      VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
    `).run(
      data.id,
      data.username.trim().toLowerCase(),
      data.email.trim().toLowerCase(),
      data.passwordHash,
      data.fullName.trim(),
      data.role,
      data.phone || null,
      data.avatarUrl || null
    );

    return db.prepare('SELECT id, username, email, full_name, role, is_active, phone, avatar_url, created_at FROM profiles WHERE id = ?').get(data.id);
  }

  public update(id: string, data: any) {
    const existing = this.findById(id);
    if (!existing) return undefined;

    db.prepare(`
      UPDATE profiles SET
        username = ?,
        email = ?,
        full_name = ?,
        role = ?,
        phone = ?,
        avatar_url = ?,
        is_active = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      data.username !== undefined ? data.username.trim().toLowerCase() : existing.username,
      data.email !== undefined ? data.email.trim().toLowerCase() : existing.email,
      data.full_name !== undefined ? data.full_name.trim() : existing.full_name,
      data.role !== undefined ? data.role : existing.role,
      data.phone !== undefined ? (data.phone ? data.phone.trim() : null) : existing.phone,
      data.avatar_url !== undefined ? (data.avatar_url || null) : existing.avatar_url,
      data.is_active !== undefined ? Number(data.is_active) : Number(existing.is_active ?? 1),
      id
    );

    if (data.passwordHash) {
      db.prepare(`
        UPDATE profiles
        SET password_hash = ?, token_version = COALESCE(token_version, 1) + 1, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(data.passwordHash, id);
      db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(id);
    }

    return db.prepare('SELECT id, username, email, full_name, role, is_active, phone, avatar_url, created_at, updated_at FROM profiles WHERE id = ?').get(id);
  }

  public resetPassword(id: string, passwordHash: string) {
    db.prepare(`
      UPDATE profiles
      SET password_hash = ?,
          token_version = COALESCE(token_version, 1) + 1,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(passwordHash, id);
    db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(id);
  }

  public toggleActive(id: string, newStatus: number) {
    db.prepare(`
      UPDATE profiles
      SET is_active = ?,
          token_version = CASE WHEN ? = 0 THEN COALESCE(token_version, 1) + 1 ELSE COALESCE(token_version, 1) END,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(newStatus, newStatus, id);
    if (newStatus === 0) {
      db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(id);
    }
  }

  public hardDelete(id: string) {
    db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(id);
    db.prepare('DELETE FROM profiles WHERE id = ?').run(id);
  }

  public executeTransaction<T>(fn: () => T): T {
    const tx = db.transaction(fn);
    return tx();
  }
}

export const usersRepository = new UsersRepository();
