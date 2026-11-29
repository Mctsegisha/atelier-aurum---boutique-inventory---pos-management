import { db } from '../../database/connection.js';

export interface ProfileRecord {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  full_name: string;
  role: 'admin' | 'store_person' | 'sales';
  is_active: number;
  token_version?: number;
  phone?: string;
  avatar_url?: string;
  created_at: string;
  updated_at: string;
}

const PROFILE_AUTH_COLUMNS = `
  id, username, email, password_hash, full_name, role, is_active, COALESCE(token_version, 1) as token_version, phone, avatar_url, created_at, updated_at
`;

export class AuthRepository {
  public findByCredential(credential: string): ProfileRecord | undefined {
    const term = credential.trim().toLowerCase();

    // Check direct email or username match using functional indexes on LOWER(email) / LOWER(username)
    let user = db.prepare(`
      SELECT ${PROFILE_AUTH_COLUMNS} FROM profiles
      WHERE LOWER(email) = ? OR LOWER(username) = ?
      LIMIT 1
    `).get(term, term) as ProfileRecord | undefined;

    // Brand alias support: If admin@aurastore.et or aurastore domain is entered, map to corresponding staff
    if (!user) {
      if (term === 'admin@aurastore.et' || term === 'owner@aurastore.et' || term === 'admin@hirbitcollection.com') {
        user = db.prepare(`SELECT ${PROFILE_AUTH_COLUMNS} FROM profiles WHERE role = 'admin' AND is_active = 1 LIMIT 1`).get() as ProfileRecord | undefined;
      } else if (term === 'manager@aurastore.et' || term === 'store@aurastore.et' || term === 'storeperson@hirbitcollection.com') {
        user = db.prepare(`SELECT ${PROFILE_AUTH_COLUMNS} FROM profiles WHERE role = 'store_person' AND is_active = 1 LIMIT 1`).get() as ProfileRecord | undefined;
      } else if (term === 'sales@aurastore.et' || term === 'cashier@aurastore.et' || term === 'sales@hirbitcollection.com') {
        user = db.prepare(`SELECT ${PROFILE_AUTH_COLUMNS} FROM profiles WHERE role = 'sales' AND is_active = 1 LIMIT 1`).get() as ProfileRecord | undefined;
      }
    }

    return user;
  }

  public findById(id: string): ProfileRecord | undefined {
    return db.prepare(`SELECT * FROM profiles WHERE id = ?`).get(id) as ProfileRecord | undefined;
  }

  public findActiveByRole(role: string): ProfileRecord | undefined {
    return db.prepare(`
      SELECT * FROM profiles WHERE role = ? AND is_active = 1 LIMIT 1
    `).get(role) as ProfileRecord | undefined;
  }

  public updatePassword(userId: string, passwordHash: string): void {
    db.prepare(`
      UPDATE profiles SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `).run(passwordHash, userId);
  }
}

export const authRepository = new AuthRepository();

