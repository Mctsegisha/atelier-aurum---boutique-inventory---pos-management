import { db } from '../../database/connection.js';
import { getCanonicalActiveSaleFilter } from '../reports/reports.helpers.js';

export interface CashSessionRow {
  id: string;
  opened_by_user_id?: string | null;
  opened_by_name: string;
  opened_at: string;
  closed_at?: string | null;
  opening_float: number;
  cash_sales: number;
  telebirr_sales: number;
  total_sales: number;
  expected_cash: number;
  closing_cash?: number | null;
  difference?: number | null;
  notes?: string | null;
  status: 'open' | 'closed';
  created_at?: string;
  updated_at?: string;
}

export interface LiveSalesSummary {
  cash_sales: number;
  telebirr_sales: number;
  total_sales: number;
}

export class CashSessionsRepository {
  public getActiveSession(): CashSessionRow | undefined {
    return db.prepare<CashSessionRow>(`
      SELECT * FROM cash_sessions
      WHERE status = 'open'
      ORDER BY opened_at DESC
      LIMIT 1
    `).get();
  }

  public getById(id: string): CashSessionRow | undefined {
    return db.prepare<CashSessionRow>(`
      SELECT * FROM cash_sessions
      WHERE id = ?
    `).get(id);
  }

  public getAll(limit = 100): CashSessionRow[] {
    return db.prepare<CashSessionRow>(`
      SELECT * FROM cash_sessions
      ORDER BY opened_at DESC
      LIMIT ?
    `).all(limit);
  }

  public createSession(data: {
    id: string;
    opened_by_user_id?: string | null;
    opened_by_name: string;
    opening_float: number;
    notes?: string | null;
  }): CashSessionRow {
    db.prepare(`
      INSERT INTO cash_sessions (
        id, opened_by_user_id, opened_by_name, opened_at,
        opening_float, cash_sales, telebirr_sales, total_sales,
        expected_cash, status, notes
      ) VALUES (?, ?, ?, CURRENT_TIMESTAMP, ?, 0, 0, 0, ?, 'open', ?)
    `).run(
      data.id,
      data.opened_by_user_id || null,
      data.opened_by_name,
      data.opening_float,
      data.opening_float,
      data.notes || null
    );

    return this.getById(data.id)!;
  }

  public aggregateSalesSince(openedAt: string, sessionId?: string): LiveSalesSummary {
    try {
      const row = db.prepare<{
        cash_sales: number | string | null;
        telebirr_sales: number | string | null;
        total_sales: number | string | null;
      }>(`
        SELECT
          COALESCE(SUM(CASE
            WHEN LOWER(COALESCE(pc.kind, '')) = 'cash_drawer'
              OR (pc.id IS NULL AND LOWER(COALESCE(s.payment_channel_name, s.payment_method)) = 'cash')
            THEN GREATEST(0, s.total_amount - COALESCE(s.refunded_amount, 0))
            ELSE 0
          END), 0)::numeric(14,2) as cash_sales,
          COALESCE(SUM(CASE
            WHEN LOWER(COALESCE(pc.code, '')) = 'telebirr'
              OR LOWER(COALESCE(s.payment_channel_name, s.payment_method)) IN ('mobile', 'telebirr')
            THEN GREATEST(0, s.total_amount - COALESCE(s.refunded_amount, 0))
            ELSE 0
          END), 0)::numeric(14,2) as telebirr_sales,
          COALESCE(SUM(GREATEST(0, s.total_amount - COALESCE(s.refunded_amount, 0))), 0)::numeric(14,2) as total_sales
        FROM sales s
        LEFT JOIN payment_channels pc ON s.payment_channel_id = pc.id
        WHERE (
          ${sessionId ? '(s.cash_session_id = ? OR (s.cash_session_id IS NULL AND s.created_at >= ?))' : 's.created_at >= ?'}
        )
          AND ${getCanonicalActiveSaleFilter('s')}
      `).get(...(sessionId ? [sessionId, openedAt] : [openedAt]));

      return {
        cash_sales: Math.round(Number(row?.cash_sales ?? 0) * 100) / 100,
        telebirr_sales: Math.round(Number(row?.telebirr_sales ?? 0) * 100) / 100,
        total_sales: Math.round(Number(row?.total_sales ?? 0) * 100) / 100
      };
    } catch {
      return { cash_sales: 0, telebirr_sales: 0, total_sales: 0 };
    }
  }

  public closeSession(
    id: string,
    updateData: {
      cash_sales: number;
      telebirr_sales: number;
      total_sales: number;
      expected_cash: number;
      closing_cash: number;
      difference: number;
      notes?: string | null;
    }
  ): CashSessionRow {
    db.prepare(`
      UPDATE cash_sessions SET
        closed_at = CURRENT_TIMESTAMP,
        cash_sales = ?,
        telebirr_sales = ?,
        total_sales = ?,
        expected_cash = ?,
        closing_cash = ?,
        difference = ?,
        notes = COALESCE(?, notes),
        status = 'closed',
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      updateData.cash_sales,
      updateData.telebirr_sales,
      updateData.total_sales,
      updateData.expected_cash,
      updateData.closing_cash,
      updateData.difference,
      updateData.notes || null,
      id
    );

    return this.getById(id)!;
  }
}

export const cashSessionsRepository = new CashSessionsRepository();
