import React, { useState, useEffect } from 'react';
import { api } from '../api.ts';
import { AuditLog } from '../types.ts';
import { SkeletonTableRows } from '../components/common/SkeletonLoader.tsx';
import {
  Search,
  RefreshCw,
  AlertCircle
} from 'lucide-react';

function formatAuditPayload(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'string') return val;
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

export function AuditLogsView() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [search, setSearch] = useState<string>('');
  const [actionFilter, setActionFilter] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    loadLogs();
  }, [actionFilter]);

  const loadLogs = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await api.getAuditLogs({ action: actionFilter || undefined, limit: 150 });
      setLogs(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('[AuditLogsView]', err);
      setErrorMsg(err.message || 'Failed to load security audit logs');
      setLogs([]);
    } finally {
      setIsLoading(false);
    }
  };

  const uniqueActions = Array.from(
    new Set([
      'POS_CHECKOUT',
      'PROCESS_REFUND',
      'INVENTORY_ADJUST',
      'CREATE_PRODUCT',
      'UPDATE_PRODUCT',
      'UPDATE_USER',
      'LOGIN_SUCCESS',
      'UPDATE_SETTINGS',
      'DATA_BACKUP',
      'RESTORE_BACKUP',
      'REGISTER_ASSET',
      'CREATE_PURCHASE_ORDER',
      'SEND_PO_EMAIL',
      ...logs.map(l => l.action).filter(Boolean)
    ])
  );

  const filtered = logs.filter(l => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const payloadStr = formatAuditPayload(l.new_values ?? l.old_values).toLowerCase();
    return (
      (l.action || '').toLowerCase().includes(q) ||
      (l.user_name || '').toLowerCase().includes(q) ||
      (l.entity_type || '').toLowerCase().includes(q) ||
      (l.entity_id || '').toLowerCase().includes(q) ||
      payloadStr.includes(q)
    );
  });

  return (
    <div className="p-4 sm:p-6 space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 sm:pb-6 border-b border-[#E5E0D8]">
        <div>
          <span className="text-xs uppercase tracking-widest text-[#B89B65] font-medium">
            Forensic & Compliance Oversight
          </span>
          <h1 className="text-2xl sm:text-3xl font-sans font-medium text-[#1A1A1A] mt-1">Security Audit Trail</h1>
          <p className="text-xs text-[#716D66] mt-1">
            Immutable log of all staff logins, role assignments, inventory alterations, checkouts, and configuration changes.
          </p>
        </div>

        <button
          type="button"
          onClick={loadLogs}
          disabled={isLoading}
          className="w-full sm:w-auto justify-center px-3.5 py-2 bg-white border border-[#E5E0D8] hover:border-[#1E3E31] text-[#1A1A1A] rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Logs</span>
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

      {/* Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8C8275] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search audit trail by user, action (e.g. POS_CHECKOUT, UPDATE_SETTINGS)..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-white border border-[#E5E0D8] rounded-md text-xs focus:outline-none focus:border-[#B89B65]"
          />
        </div>

        <select
          value={actionFilter}
          onChange={e => setActionFilter(e.target.value)}
          className="bg-white border border-[#E5E0D8] rounded-md text-xs px-3 py-2 focus:outline-none"
        >
          <option value="">All Audited Actions</option>
          {uniqueActions.map(act => (
            <option key={act} value={act}>{act}</option>
          ))}
        </select>
      </div>

      {/* Audit Table */}
      <div className="bg-white border border-[#E5E0D8] rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs divide-y divide-[#E5E0D8]">
            <thead className="bg-[#F9F8F6] text-[#716D66] uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Operator</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Entity Type & ID</th>
                <th className="py-3 px-4">Audit Payload / Invariants</th>
                <th className="py-3 px-4">Client IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDE8]">
              {isLoading ? (
                <SkeletonTableRows cols={6} rows={6} />
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[#716D66]">
                    No audit records match the filter.
                  </td>
                </tr>
              ) : (
                filtered.map(l => {
                  const payloadText = formatAuditPayload(l.new_values ?? l.old_values);
                  return (
                    <tr key={l.id} className="hover:bg-[#F9F8F6]/60 transition-colors">
                      <td className="py-3.5 px-4 text-[#716D66] whitespace-nowrap font-mono text-[11px]">
                        {l.created_at ? new Date(l.created_at).toLocaleString() : '—'}
                      </td>

                      <td className="py-3.5 px-4">
                        <p className="font-medium text-[#1A1A1A]">{l.user_name || 'System'}</p>
                        <span className="text-[10px] text-[#716D66] uppercase">{l.user_role || 'Daemon'}</span>
                      </td>

                      <td className="py-3.5 px-4 font-mono font-semibold text-[#1A1A1A]">
                        <span className="px-1.5 py-0.5 bg-[#EFECE6] rounded text-[11px] text-[#2C2B29]">
                          {l.action}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="font-semibold text-[#59554F]">{l.entity_type}</span>
                        {l.entity_id && (
                          <span className="block font-mono text-[10px] text-[#8C8275]">{l.entity_id}</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-mono text-[11px] text-[#59554F] max-w-sm truncate" title={payloadText}>
                        {payloadText}
                      </td>

                      <td className="py-3.5 px-4 font-mono text-[11px] text-[#716D66]">
                        {l.ip_address || '—'}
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
