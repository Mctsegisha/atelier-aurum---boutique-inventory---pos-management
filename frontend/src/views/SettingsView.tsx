import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../api.ts';
import { BusinessSettings } from '../types.ts';
import {
  Save,
  CheckCircle2,
  Building,
  Receipt,
  Percent,
  AlertCircle,
  Download,
  Upload,
  Database,
  ShieldAlert,
  FileJson
} from 'lucide-react';

type BackupRange = 'daily' | 'weekly' | 'monthly' | 'custom' | 'all';

export function SettingsView() {
  const { role } = useAuth();
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form fields
  const [businessName, setBusinessName] = useState<string>('Hirbit Collection');
  const [tagline, setTagline] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [address, setAddress] = useState<string>('');
  const [currencySymbol, setCurrencySymbol] = useState<string>('ETB');
  const [taxRate, setTaxRate] = useState<number>(0.15);
  const [lowStockThreshold, setLowStockThreshold] = useState<number>(5);
  const [receiptHeader, setReceiptHeader] = useState<string>('');
  const [receiptFooter, setReceiptFooter] = useState<string>('');
  const [allowNegativeInventory, setAllowNegativeInventory] = useState<boolean>(false);
  const [returnPolicyDays, setReturnPolicyDays] = useState<number>(14);

  // Data Backup state
  const [backupRange, setBackupRange] = useState<BackupRange>('daily');
  const [backupStartDate, setBackupStartDate] = useState<string>('');
  const [backupEndDate, setBackupEndDate] = useState<string>('');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [backupStatusMsg, setBackupStatusMsg] = useState<string | null>(null);

  // Restore Backup state (Admin only)
  const restoreFileRef = useRef<HTMLInputElement | null>(null);
  const [pendingRestorePayload, setPendingRestorePayload] = useState<any | null>(null);
  const [pendingRestoreFileName, setPendingRestoreFileName] = useState<string>('');
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [restoreResultMsg, setRestoreResultMsg] = useState<string | null>(null);
  const [restoreErrorMsg, setRestoreErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const s = await api.getSettings();
      setSettings(s);
      setBusinessName(s.business_name || 'Hirbit Collection');
      setTagline(s.tagline || '');
      setPhone(s.phone || '');
      setEmail(s.email || '');
      setAddress(s.address || '');
      setCurrencySymbol(s.currency_symbol || 'ETB');
      setTaxRate(Number(s.tax_rate ?? 0.15));
      setLowStockThreshold(Number(s.low_stock_threshold ?? 5));
      setReceiptHeader(s.receipt_header || '');
      setReceiptFooter(s.receipt_footer || '');
      setAllowNegativeInventory(Boolean(Number(s.allow_negative_inventory ?? 0)));
      setReturnPolicyDays(Number(s.return_policy_days ?? 14));
    } catch (err: any) {
      console.error('[SettingsView loadSettings]', err);
      setErrorMsg(err.message || 'Failed to load store configuration');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role !== 'admin') {
      setErrorMsg('Only the Admin may update store configuration.');
      return;
    }

    setIsSaving(true);
    setSaveSuccess(false);
    setErrorMsg(null);

    try {
      const updated = await api.updateSettings({
        business_name: businessName.trim() || 'Hirbit Collection',
        tagline,
        phone,
        email,
        address,
        currency_symbol: currencySymbol,
        tax_rate: Number(taxRate),
        low_stock_threshold: Number(lowStockThreshold),
        receipt_header: receiptHeader,
        receipt_footer: receiptFooter,
        allow_negative_inventory: allowNegativeInventory ? 1 : 0,
        return_policy_days: Number(returnPolicyDays)
      });
      setSettings(updated);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch (err: any) {
      console.error('[SettingsView handleSave]', err);
      setErrorMsg(err.message || 'Failed to save store configuration');
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportBackup = async () => {
    if (role !== 'admin') return;
    if (backupRange === 'custom' && !backupStartDate && !backupEndDate) {
      setErrorMsg('Please select at least a start date or end date for a custom backup range.');
      return;
    }

    setIsExporting(true);
    setBackupStatusMsg(null);
    setErrorMsg(null);
    try {
      const backup = await api.exportBackup({
        range: backupRange,
        start_date: backupRange === 'custom' && backupStartDate ? backupStartDate : undefined,
        end_date: backupRange === 'custom' && backupEndDate ? backupEndDate : undefined
      });

      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().split('T')[0];
      const a = document.createElement('a');
      a.href = url;
      a.download = `hirbit-collection-backup-${backupRange}-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      const totalRows = Object.values(backup.counts || {}).reduce((sum: number, c: any) => sum + Number(c || 0), 0);
      setBackupStatusMsg(`Backup exported (${totalRows} records across ${Object.keys(backup.counts || {}).length} tables).`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to export backup');
    } finally {
      setIsExporting(false);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setRestoreResultMsg(null);
    setRestoreErrorMsg(null);
    setPendingRestorePayload(null);
    setPendingRestoreFileName('');

    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
        setRestoreErrorMsg('Invalid backup file: missing "data" object.');
        return;
      }
      setPendingRestorePayload(parsed);
      setPendingRestoreFileName(file.name);
    } catch {
      setRestoreErrorMsg('Could not parse backup file. Please upload a valid .json backup.');
    }
  };

  const handleConfirmRestore = async () => {
    if (role !== 'admin' || !pendingRestorePayload) return;
    if (!confirm('Restoring a backup will upsert and overwrite matching store records in the database. Continue?')) {
      return;
    }

    setIsRestoring(true);
    setRestoreErrorMsg(null);
    setRestoreResultMsg(null);
    try {
      const res = await api.restoreBackup({
        version: pendingRestorePayload.version,
        exported_at: pendingRestorePayload.exported_at,
        data: pendingRestorePayload.data
      });
      setRestoreResultMsg(res.message || `Restored ${res.total_rows_restored} records.`);
      setPendingRestorePayload(null);
      setPendingRestoreFileName('');
      if (restoreFileRef.current) restoreFileRef.current.value = '';
      await loadSettings();
    } catch (err: any) {
      setRestoreErrorMsg(err.message || 'Failed to restore backup');
    } finally {
      setIsRestoring(false);
    }
  };

  const pendingRestoreTotalRows = pendingRestorePayload?.data
    ? Object.values(pendingRestorePayload.data).reduce(
        (sum: number, rows: any) => sum + (Array.isArray(rows) ? rows.length : 0),
        0
      )
    : 0;

  return (
    <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 sm:pb-6 border-b border-[#E5E0D8]">
        <div>
          <span className="text-xs uppercase tracking-widest text-[#B89B65] font-medium">
            System Preferences
          </span>
          <h1 className="text-2xl sm:text-3xl font-sans font-medium text-[#1A1A1A] mt-1">Store Configuration</h1>
          <p className="text-xs text-[#716D66] mt-1">
            Configure store identity, taxation, low-stock notifications, printed receipt templates, and data backups.
          </p>
        </div>

        {saveSuccess && (
          <div className="flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-md border border-emerald-200 self-start sm:self-auto">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Configuration saved</span>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={loadSettings}
            className="text-xs font-semibold underline text-red-800 hover:text-red-900 cursor-pointer shrink-0"
          >
            Reload
          </button>
        </div>
      )}

      {isLoading && !settings ? (
        <div className="space-y-4">
          <div className="h-44 bg-white rounded-xl border border-[#E5E0D8] animate-pulse" />
          <div className="h-44 bg-white rounded-xl border border-[#E5E0D8] animate-pulse" />
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6 text-xs">
          {/* Section 1: Business Identity */}
          <div className="bg-white rounded-xl border border-[#E5E0D8] p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E5E0D8]">
              <Building className="w-4 h-4 text-[#B89B65]" />
              <h3 className="font-sans text-base font-semibold text-[#1A1A1A]">Store Identity</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[#59554F] font-medium mb-1">Store Name</label>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={e => setBusinessName(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
                />
              </div>
              <div>
                <label className="block text-[#59554F] font-medium mb-1">Tagline</label>
                <input
                  type="text"
                  value={tagline}
                  onChange={e => setTagline(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[#59554F] font-medium mb-1">Store Phone</label>
                <input
                  type="text"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
                />
              </div>
              <div>
                <label className="block text-[#59554F] font-medium mb-1">Store Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
                />
              </div>
              <div>
                <label className="block text-[#59554F] font-medium mb-1">Store Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={e => setAddress(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Financial & Stock Policy */}
          <div className="bg-white rounded-xl border border-[#E5E0D8] p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E5E0D8]">
              <Percent className="w-4 h-4 text-[#B89B65]" />
              <h3 className="font-sans text-base font-semibold text-[#1A1A1A]">Taxation & Inventory Policy</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[#59554F] font-medium mb-1">VAT / Tax Rate (e.g. 0.15 = 15%)</label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  max="1"
                  value={taxRate}
                  onChange={e => setTaxRate(Number(e.target.value))}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65] tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">Global Low-Stock Alert Trigger (Units)</label>
                <input
                  type="number"
                  min="0"
                  value={lowStockThreshold}
                  onChange={e => setLowStockThreshold(Number(e.target.value))}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65] tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">Return Window (Days)</label>
                <input
                  type="number"
                  min="0"
                  value={returnPolicyDays}
                  onChange={e => setReturnPolicyDays(Number(e.target.value))}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65] tabular-nums"
                />
              </div>
            </div>

            <div className="p-3 bg-[#F9F8F6] rounded-lg border border-[#E5E0D8] flex items-center justify-between gap-3">
              <div>
                <span className="font-semibold text-[#1A1A1A] block">Disallow Negative Inventory</span>
                <p className="text-[11px] text-[#716D66]">
                  Strictly blocks sales or checkout if on-hand variant quantity is 0 or less.
                </p>
              </div>
              <input
                type="checkbox"
                checked={!allowNegativeInventory}
                onChange={e => setAllowNegativeInventory(!e.target.checked)}
                className="w-4 h-4 rounded text-[#B89B65] focus:ring-0 cursor-pointer shrink-0"
              />
            </div>
          </div>

          {/* Section 3: Receipt Template */}
          <div className="bg-white rounded-xl border border-[#E5E0D8] p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E5E0D8]">
              <Receipt className="w-4 h-4 text-[#B89B65]" />
              <h3 className="font-sans text-base font-semibold text-[#1A1A1A]">Printed Thermal Receipt Slip</h3>
            </div>

            <div>
              <label className="block text-[#59554F] font-medium mb-1">Header Top Line</label>
              <input
                type="text"
                value={receiptHeader}
                onChange={e => setReceiptHeader(e.target.value)}
                className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
              />
            </div>

            <div>
              <label className="block text-[#59554F] font-medium mb-1">Footer Policy Notice</label>
              <textarea
                rows={2}
                value={receiptFooter}
                onChange={e => setReceiptFooter(e.target.value)}
                className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
              />
            </div>
          </div>

          {role === 'admin' && (
            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={isSaving}
                className="w-full sm:w-auto justify-center px-6 py-2.5 bg-[#1A1A1A] hover:bg-[#B89B65] text-white rounded-md text-xs font-medium uppercase tracking-wider flex items-center gap-2 transition-colors shadow-xs cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{isSaving ? 'Saving...' : 'Save Configuration'}</span>
              </button>
            </div>
          )}
        </form>
      )}

      {/* Section 4: Data Backup & Full Store Restore (Admin Only) */}
      {role === 'admin' && (
        <div className="space-y-6 pt-2 text-xs">
          {/* Data Backup Export */}
          <div className="bg-white rounded-xl border border-[#E5E0D8] p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E5E0D8]">
              <Database className="w-4 h-4 text-[#1C4E3D]" />
              <div>
                <h3 className="font-sans text-base font-semibold text-[#1A1A1A]">Data Backup & Export</h3>
                <p className="text-[11px] text-[#716D66]">
                  Export store catalog, inventory, settings, and transactional records for daily, weekly, monthly, or custom periods.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { id: 'daily', label: 'Daily (Today)' },
                { id: 'weekly', label: 'Weekly (7 Days)' },
                { id: 'monthly', label: 'Monthly (30 Days)' },
                { id: 'custom', label: 'Custom Range' },
                { id: 'all', label: 'Full Store (All Time)' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBackupRange(opt.id as BackupRange)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    backupRange === opt.id
                      ? 'bg-[#1C4E3D] text-white border-[#1C4E3D]'
                      : 'bg-[#F9F8F6] text-[#59554F] border-[#E5E0D8] hover:border-[#1C4E3D]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {backupRange === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[#59554F] font-medium mb-1">Start Date</label>
                  <input
                    type="date"
                    value={backupStartDate}
                    onChange={e => setBackupStartDate(e.target.value)}
                    className="w-full p-2 border border-[#E5E0D8] rounded bg-[#F9F8F6] focus:outline-none focus:border-[#1C4E3D]"
                  />
                </div>
                <div>
                  <label className="block text-[#59554F] font-medium mb-1">End Date</label>
                  <input
                    type="date"
                    value={backupEndDate}
                    onChange={e => setBackupEndDate(e.target.value)}
                    className="w-full p-2 border border-[#E5E0D8] rounded bg-[#F9F8F6] focus:outline-none focus:border-[#1C4E3D]"
                  />
                </div>
              </div>
            )}

            {backupStatusMsg && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{backupStatusMsg}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleExportBackup}
                disabled={isExporting}
                className="w-full sm:w-auto justify-center px-5 py-2.5 bg-[#1C4E3D] hover:bg-[#143B2E] text-white rounded-md text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                <span>{isExporting ? 'Preparing Backup...' : 'Download Backup (.json)'}</span>
              </button>
            </div>
          </div>

          {/* Full Store Backup Restore (Admin Only) */}
          <div className="bg-white rounded-xl border border-amber-200 p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-amber-100">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              <div>
                <h3 className="font-sans text-base font-semibold text-[#1A1A1A]">Full Store Backup Restore (Admin Only)</h3>
                <p className="text-[11px] text-[#716D66]">
                  Upload a previously exported Hirbit Collection `.json` backup file to restore store configuration, catalog, inventory, and transactions.
                </p>
              </div>
            </div>

            <div className="p-4 border border-dashed border-[#D8D2C7] rounded-xl bg-[#FAF9F7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileJson className="w-5 h-5 text-[#B89B65] shrink-0" />
                <div className="min-w-0">
                  <p className="font-medium text-[#1A1A1A] truncate">
                    {pendingRestoreFileName || 'Select a backup .json file'}
                  </p>
                  {pendingRestorePayload && (
                    <p className="text-[11px] text-[#716D66]">
                      {pendingRestoreTotalRows} records · Range: {pendingRestorePayload.range || 'unknown'} · Exported:{' '}
                      {pendingRestorePayload.exported_at
                        ? new Date(pendingRestorePayload.exported_at).toLocaleString()
                        : 'N/A'}
                    </p>
                  )}
                </div>
              </div>

              <label className="px-4 py-2 bg-white border border-[#E5E0D8] hover:border-[#1A1A1A] rounded-lg text-xs font-medium text-[#1A1A1A] cursor-pointer text-center shrink-0">
                <span>Choose Backup File</span>
                <input
                  ref={restoreFileRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleSelectRestoreFile}
                  className="hidden"
                />
              </label>
            </div>

            {restoreErrorMsg && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{restoreErrorMsg}</span>
              </div>
            )}

            {restoreResultMsg && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{restoreResultMsg}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleConfirmRestore}
                disabled={!pendingRestorePayload || isRestoring}
                className="w-full sm:w-auto justify-center px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-md text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                <span>{isRestoring ? 'Restoring Store Data...' : 'Restore Store Backup'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
