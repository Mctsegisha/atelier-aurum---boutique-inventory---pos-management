import { db } from '../../database/connection.js';
import { STORE_TIMEZONE } from '../reports/reports.helpers.js';

export interface AuditLogRecord {
  id: string;
  user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_values: string | null;
  new_values: string | null;
  ip_address: string | null;
  created_at: string;
  user_name?: string;
  user_role?: string;
}

const ACTION_GROUP_MAP: Record<string, string[]> = {
  login: ['LOGIN_SUCCESS', 'QUICK_SWITCH'],
  failed_login: ['LOGIN_FAILED'],
  logout: ['LOGOUT'],
  create_sale: ['POS_CHECKOUT', 'CREATE_SALE'],
  process_return: ['REFUND_PROCESSED', 'PROCESS_REFUND'],
  create_product: ['CREATE_PRODUCT'],
  update_product: ['UPDATE_PRODUCT', 'APPROVE_PRODUCT', 'REJECT_PRODUCT', 'ARCHIVE_PRODUCT'],
  inventory_adjust: ['STOCK_ADJUSTMENT', 'STOCK_RECEIVED', 'UPDATE_VARIANT'],
  open_cash_session: ['OPEN_CASH_SESSION', 'START_SHIFT'],
  close_cash_session: ['CLOSE_CASH_SESSION', 'CLOSE_SHIFT'],
  purchase_order: ['CREATE_PURCHASE_ORDER', 'RECEIVE_PURCHASE_ORDER', 'CANCEL_PURCHASE_ORDER', 'RECORD_PO_PAYMENT', 'SEND_PO_EMAIL'],
  users_settings: ['CREATE_USER', 'UPDATE_USER', 'RESET_USER_PASSWORD', 'TOGGLE_USER_ACTIVE', 'DELETE_USER', 'ARCHIVE_USER', 'UPDATE_SETTINGS', 'ADD_PAYMENT_CHANNEL', 'RETIRE_PAYMENT_CHANNEL', 'ACTIVATE_PAYMENT_CHANNEL']
};

export interface AuditLogQueryFilters {
  limit?: number;
  action?: string;
  entityType?: string;
  from?: string;
  to?: string;
  search?: string;
}

export class AuditRepository {
  public insertLog(log: {
    id: string;
    userId: string | null;
    action: string;
    entityType: string;
    entityId: string | null;
    oldValues: string | null;
    newValues: string | null;
    ipAddress: string | null;
  }): void {
    db.prepare(`
      INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, old_values, new_values, ip_address)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      log.id,
      log.userId,
      log.action,
      log.entityType,
      log.entityId,
      log.oldValues,
      log.newValues,
      log.ipAddress
    );
  }

  public getLogs(
    limitOrFilters: number | AuditLogQueryFilters = 100,
    actionArg?: string,
    entityTypeArg?: string
  ): AuditLogRecord[] {
    const filters: AuditLogQueryFilters =
      typeof limitOrFilters === 'object' && limitOrFilters !== null
        ? limitOrFilters
        : { limit: limitOrFilters, action: actionArg, entityType: entityTypeArg };

    const limit = Math.min(500, Math.max(1, Number(filters.limit || 150)));
    const localDateExpr = `(a.created_at AT TIME ZONE '${STORE_TIMEZONE}')::date`;

    let sql = `
      SELECT a.*, u.full_name as user_name, u.role as user_role
      FROM audit_logs a
      LEFT JOIN profiles u ON a.user_id = u.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (filters.action && filters.action.trim()) {
      const normalized = filters.action.trim().toLowerCase();
      const groupActions = ACTION_GROUP_MAP[normalized];
      if (groupActions && groupActions.length > 0) {
        const placeholders = groupActions.map(() => '?').join(', ');
        sql += ` AND UPPER(a.action) IN (${placeholders})`;
        params.push(...groupActions.map(a => a.toUpperCase()));
      } else {
        sql += ` AND UPPER(a.action) = UPPER(?)`;
        params.push(filters.action.trim());
      }
    }

    if (filters.entityType && filters.entityType.trim()) {
      sql += ` AND UPPER(a.entity_type) = UPPER(?)`;
      params.push(filters.entityType.trim());
    }

    if (filters.from && filters.from.trim()) {
      sql += ` AND ${localDateExpr} >= ?::date`;
      params.push(filters.from.trim());
    }

    if (filters.to && filters.to.trim()) {
      sql += ` AND ${localDateExpr} <= ?::date`;
      params.push(filters.to.trim());
    }

    if (filters.search && filters.search.trim()) {
      const term = `%${filters.search.trim()}%`;
      sql += ` AND (
        COALESCE(u.full_name, '') ILIKE ?
        OR COALESCE(a.action, '') ILIKE ?
        OR COALESCE(a.entity_type, '') ILIKE ?
        OR COALESCE(a.entity_id, '') ILIKE ?
        OR COALESCE(a.new_values, '') ILIKE ?
        OR COALESCE(a.old_values, '') ILIKE ?
      )`;
      params.push(term, term, term, term, term, term);
    }

    sql += ` ORDER BY a.created_at DESC LIMIT ?`;
    params.push(limit);

    return db.prepare(sql).all(...params) as AuditLogRecord[];
  }

  public getNotifications(limit = 50): any[] {
    return db.prepare(`
      SELECT * FROM notifications ORDER BY created_at DESC LIMIT ?
    `).all(limit);
  }

  public markNotificationAsRead(id: string): void {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ?`).run(id);
  }

  public markAllNotificationsAsRead(): void {
    db.prepare(`UPDATE notifications SET is_read = 1`).run();
  }

  public insertNotification(id: string, type: string, title: string, message: string, link?: string): void {
    db.prepare(`
      INSERT INTO notifications (id, type, title, message, link)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, type, title, message, link || null);
  }
}

export const auditRepository = new AuditRepository();

