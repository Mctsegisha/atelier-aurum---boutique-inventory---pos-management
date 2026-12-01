import React, { useState, useEffect } from 'react';
import { api } from '../api.ts';
import { AuditLog } from '../types.ts';
import { SkeletonTableRows } from '../components/common/SkeletonLoader.tsx';
import { RefreshCw, AlertCircle, Search } from 'lucide-react';

interface ActionOption {
  value: string;
  label: string;
}

const ACTION_TYPE_OPTIONS: ActionOption[] = [
  { value: '', label: 'All actions' },
  { value: 'login', label: 'Login' },
  { value: 'logout', label: 'Logout' },
  { value: 'failed_login', label: 'Failed Login' },
  { value: 'create_sale', label: 'Create Sale' },
  { value: 'process_return', label: 'Process Return' },
  { value: 'create_product', label: 'Create Product' },
  { value: 'update_product', label: 'Update Product' },
  { value: 'inventory_adjust', label: 'Inventory Adjustment' },
  { value: 'open_cash_session', label: 'Open Cash Session' },
  { value: 'close_cash_session', label: 'Close Cash Session' },
  { value: 'purchase_order', label: 'Purchase Order' },
  { value: 'users_settings', label: 'Users & Settings' }
];

function formatActivityActionLabel(rawAction: string): string {
  const upper = (rawAction || '').toUpperCase();
  const map: Record<string, string> = {
    LOGIN_SUCCESS: 'login',
    LOGIN_FAILED: 'failed login',
    LOGOUT: 'logout',
    QUICK_SWITCH: 'role switch',
    POS_CHECKOUT: 'create sale',
    CREATE_SALE: 'create sale',
    REFUND_PROCESSED: 'process return',
    PROCESS_REFUND: 'process return',
    CREATE_PRODUCT: 'create product',
    UPDATE_PRODUCT: 'update product',
    APPROVE_PRODUCT: 'approve product',
    REJECT_PRODUCT: 'reject product',
    ARCHIVE_PRODUCT: 'archive product',
    STOCK_ADJUSTMENT: 'inventory adjust',
    STOCK_RECEIVED: 'receive stock',
    OPEN_CASH_SESSION: 'open cash session',
    CLOSE_CASH_SESSION: 'close cash session',
    START_SHIFT: 'open shift',
    CLOSE_SHIFT: 'close shift',
    CREATE_PURCHASE_ORDER: 'create po',
    RECEIVE_PURCHASE_ORDER: 'receive po',
    SEND_PO_EMAIL: 'email po',
    UPDATE_SETTINGS: 'update settings'
  };
  if (map[upper]) return map[upper];
  return (rawAction || 'activity').toLowerCase().replace(/_/g, ' ');
}

function getActionBadgeStyle(rawAction: string): string {
  const upper = (rawAction || '').toUpperCase();
  if (upper.includes('CLOSE_CASH') || upper.includes('REFUND') || upper.includes('FAILED') || upper.includes('REJECT') || upper.includes('DELETE')) {
    return 'bg-rose-50 text-rose-800 border-rose-200';
  }
  if (upper.includes('OPEN_CASH') || upper.includes('POS_CHECKOUT') || upper.includes('CREATE_SALE') || upper.includes('APPROVE')) {
    return 'bg-[#EAF3EE] text-[#1C4E3D] border-[#CBE2D6]';
  }
  if (upper.includes('LOGIN') || upper.includes('LOGOUT')) {
    return 'bg-slate-100 text-slate-700 border-slate-200';
  }
  return 'bg-[#FAF9F7] text-[#59554F] border-[#E5E0D8]';
}

function formatActivityTimestamp(dateStr?: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
}

function formatAuditDetails(raw: unknown, oldRaw?: unknown): string {
  const target = raw !== null && raw !== undefined && raw !== '' ? raw : oldRaw;
  if (target === null || target === undefined || target === '') return '—';
  if (typeof target === 'string') {
    try {
      const parsed = JSON.parse(target);
      return JSON.stringify(parsed);
    } catch {
      return target;
    }
  }
  try {
    return JSON.stringify(target);
  } catch {
    return String(target);
  }
}

export function AuditLogsView() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [actionType, setActionType] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    loadLogs();
  }, [actionType, fromDate, toDate, debouncedSearch]);

  const loadLogs = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await api.getAuditLogs({
        action_type: actionType || undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
        search: debouncedSearch.trim() || undefined,
        limit: 200
      });
      setLogs(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('[AuditLogsView]', err);
      setErrorMsg(err.message || 'Failed to load activity logs');
      setLogs([]);
    } finally {
      setIsLoading(false);
    }
  };

  const hasFilters = Boolean(actionType || fromDate || toDate || search);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-5 w-full font-sans overflow-x-hidden">
      {/* Header matching Activity reference */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#1A1A1A] font-sans tracking-tight">
            Activity
          </h1>
          <p className="text-xs text-[#716D66] mt-0.5">
            Track staff logins, sales, returns, catalog changes, and register cash sessions.
          </p>
        </div>

        <button
          type="button"
          onClick={loadLogs}
          disabled={isLoading}
          className="w-fit px-3.5 py-2 bg-white border border-[#E5E0D8] hover:border-[#1C4E3D] text-[#1A1A1A] rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={loadLogs}
            className="text-xs font-semibold underline text-red-800 hover:text-red-900 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Reference Filter Bar: Action Type + From + To + Search */}
      <div className="bg-white border border-[#E5E0D8] rounded-xl p-4 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-medium text-[#716D66] mb-1">
              Action Type
            </label>
            <select
              value={actionType}
              onChange={e => setActionType(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#E5E0D8] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1C4E3D]"
            >
              {ACTION_TYPE_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#716D66] mb-1">
              From
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={e => setFromDate(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#E5E0D8] rounded-lg font-mono tabular-nums text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1C4E3D]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#716D66] mb-1">
              To
            </label>
            <input
              type="date"
              value={toDate}
              onChange={e => setToDate(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#E5E0D8] rounded-lg font-mono tabular-nums text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1C4E3D]"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#8C8275] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Filter by user or details..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-2 bg-[#FAF9F7] border border-[#E5E0D8] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1C4E3D]"
              />
            </div>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setActionType('');
                  setFromDate('');
                  setToDate('');
                  setSearch('');
                }}
                className="px-3 py-2 border border-[#E5E0D8] hover:bg-[#FAF9F7] rounded-lg text-xs font-medium text-[#59554F] cursor-pointer shrink-0"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Activity Table */}
      <div className="bg-white border border-[#E5E0D8] rounded-xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs divide-y divide-[#E5E0D8]">
            <thead className="bg-[#FAF9F7] text-[#716D66] uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">DATE / TIME</th>
                <th className="py-3 px-4">USER</th>
                <th className="py-3 px-4">ACTION</th>
                <th className="py-3 px-4">DETAILS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDE8]">
              {isLoading ? (
                <SkeletonTableRows cols={4} rows={8} />
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-[#716D66]">
                    No activity records match the selected filters.
                  </td>
                </tr>
              ) : (
                logs.map(l => {
                  const detailsJson = formatAuditDetails(l.new_values, l.old_values);
                  return (
                    <tr key={l.id} className="hover:bg-[#FAF9F7] transition-colors">
                      <td className="py-3.5 px-4 text-[#59554F] whitespace-nowrap font-mono tabular-nums text-[11px]">
                        {formatActivityTimestamp(l.created_at)}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-medium text-[#1A1A1A] block">
                          {l.user_name || 'System'}
                        </span>
                        {l.user_role && (
                          <span className="text-[10px] text-[#8C8275] capitalize">
                            {l.user_role.replace('_', ' ')}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-medium ${getActionBadgeStyle(
                            l.action
                          )}`}
                        >
                          {formatActivityActionLabel(l.action)}
                        </span>
                      </td>

                      <td
                        className="py-3.5 px-4 font-mono tabular-nums text-[11px] text-[#59554F] max-w-xl break-all"
                        title={detailsJson}
                      >
                        {detailsJson}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default AuditLogsView;
