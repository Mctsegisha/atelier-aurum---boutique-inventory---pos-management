import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { useStoreSettings } from '../context/StoreSettingsContext.tsx';
import { api } from '../api.ts';
import { BusinessSettings, PaymentChannel } from '../types.ts';
import { PageHeader } from '../components/common/PageHeader.tsx';
import {
  ETHIOPIAN_PAYMENT_DIRECTORY,
  DirectoryPaymentChannel,
  formatChannelKindLabel,
  getChannelNumberLabel,
  usesMerchantNumber
} from '../lib/paymentChannelsDirectory.ts';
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
  FileJson,
  CreditCard,
  Search,
  Plus,
  RotateCcw
} from 'lucide-react';

type BackupRange = 'daily' | 'weekly' | 'monthly' | 'custom' | 'all';

export function SettingsView() {
  const { role } = useAuth();
  const { updateLocalStoreSettings } = useStoreSettings();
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

  // Payment Channels state
  const [paymentChannels, setPaymentChannels] = useState<PaymentChannel[]>([]);
  const [channelSearch, setChannelSearch] = useState<string>('');
  const [expandedDirectoryCode, setExpandedDirectoryCode] = useState<string | null>(null);
  const [directoryNumberInput, setDirectoryNumberInput] = useState<string>('');
  const [directoryInlineError, setDirectoryInlineError] = useState<string | null>(null);
  const [manualChannelName, setManualChannelName] = useState<string>('');
  const [manualChannelKind, setManualChannelKind] = useState<'bank_account' | 'mobile_wallet' | 'card' | 'other'>('bank_account');
  const [manualChannelAccount, setManualChannelAccount] = useState<string>('');
  const [manualChannelAskRef, setManualChannelAskRef] = useState<boolean>(false);
  const [isSavingChannel, setIsSavingChannel] = useState<boolean>(false);
  const [channelFeedback, setChannelFeedback] = useState<string | null>(null);

  useEffect(() => {
    loadSettings();
    loadPaymentChannels();
  }, []);

  const loadPaymentChannels = async () => {
    try {
      const list = await api.getPaymentChannels(false);
      setPaymentChannels(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error('[SettingsView loadPaymentChannels]', err);
    }
  };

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
      updateLocalStoreSettings(updated);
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

  const handleOpenDirectoryRow = (entry: DirectoryPaymentChannel) => {
    setExpandedDirectoryCode(entry.code);
    setDirectoryNumberInput('');
    setDirectoryInlineError(null);
  };

  const handleCancelDirectoryRow = () => {
    setExpandedDirectoryCode(null);
    setDirectoryNumberInput('');
    setDirectoryInlineError(null);
  };

  const handleSubmitDirectoryChannel = async (e: React.FormEvent, entry: DirectoryPaymentChannel) => {
    e.preventDefault();
    if (role !== 'admin') return;

    const trimmedNumber = directoryNumberInput.trim();
    const fieldLabel = getChannelNumberLabel(entry.code);
    if (!trimmedNumber) {
      setDirectoryInlineError(`Please enter the ${fieldLabel.toLowerCase()} for ${entry.name}.`);
      return;
    }

    setIsSavingChannel(true);
    setChannelFeedback(null);
    setDirectoryInlineError(null);
    setErrorMsg(null);
    try {
      await api.createPaymentChannel({
        code: entry.code,
        name: entry.name,
        short_name: entry.provider,
        kind: entry.kind,
        provider: entry.provider,
        account_number: trimmedNumber,
        account_or_merchant_number: trimmedNumber,
        ask_reference: true
      });
      setChannelFeedback(`Added "${entry.name}" (${fieldLabel}: ${trimmedNumber}) to active POS payment channels.`);
      handleCancelDirectoryRow();
      await loadPaymentChannels();
    } catch (err: any) {
      setDirectoryInlineError(err.message || `Failed to add ${entry.name}`);
    } finally {
      setIsSavingChannel(false);
    }
  };

  const handleAddManualChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role !== 'admin' || !manualChannelName.trim()) return;
    setIsSavingChannel(true);
    setChannelFeedback(null);
    setErrorMsg(null);
    try {
      await api.createPaymentChannel({
        name: manualChannelName.trim(),
        kind: manualChannelKind,
        account_number: manualChannelAccount.trim() || null,
        ask_reference: manualChannelAskRef
      });
      setChannelFeedback(`Added "${manualChannelName.trim()}" to active POS payment channels.`);
      setManualChannelName('');
      setManualChannelAccount('');
      setManualChannelAskRef(false);
      await loadPaymentChannels();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to add payment channel');
    } finally {
      setIsSavingChannel(false);
    }
  };

  const handleToggleRetireChannel = async (ch: PaymentChannel) => {
    if (role !== 'admin' || ch.is_default === 1) return;
    setChannelFeedback(null);
    setErrorMsg(null);
    try {
      await api.toggleRetirePaymentChannel(ch.id);
      await loadPaymentChannels();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update channel status');
    }
  };

  const activeChannels = paymentChannels.filter(ch => Number(ch.is_active ?? 1) === 1);
  const retiredChannels = paymentChannels.filter(ch => Number(ch.is_active ?? 1) === 0);
  const activeChannelCodes = new Set(activeChannels.map(ch => (ch.code || '').toLowerCase()));
  const filteredDirectory = ETHIOPIAN_PAYMENT_DIRECTORY.filter(d => {
    const q = channelSearch.trim().toLowerCase();
    if (!q) return true;
    return d.name.toLowerCase().includes(q) || d.provider.toLowerCase().includes(q) || d.kind.toLowerCase().includes(q);
  });

  return (
    <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 max-w-4xl">
      <PageHeader
        eyebrow="System Preferences"
        title="Store Configuration"
        subtitle="Configure store identity, taxation, low-stock notifications, printed receipt templates, and data backups."
        actions={
          saveSuccess ? (
            <div className="flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-md border border-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Configuration saved</span>
            </div>
          ) : undefined
        }
      />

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

          {/* Section 3: Receipt Template & Live RECEIPT PREVIEW */}
          <div className="bg-white rounded-xl border border-[#E5E0D8] p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E5E0D8]">
              <Receipt className="w-4 h-4 text-[#B89B65]" />
              <h3 className="font-sans text-base font-semibold text-[#1A1A1A]">Printed Thermal Receipt Slip</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[#59554F] font-medium mb-1">Receipt Header Text</label>
                <textarea
                  rows={3}
                  placeholder="Text shown at top of receipt"
                  value={receiptHeader}
                  onChange={e => setReceiptHeader(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">Receipt Footer Text</label>
                <textarea
                  rows={3}
                  placeholder="Text shown at bottom of receipt"
                  value={receiptFooter}
                  onChange={e => setReceiptFooter(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>
            </div>

            {/* Live RECEIPT PREVIEW */}
            <div className="pt-2">
              <span className="block text-[10px] font-semibold uppercase tracking-widest text-[#716D66] mb-2">
                RECEIPT PREVIEW
              </span>
              <div className="max-w-sm mx-auto bg-[#FAF9F7] border border-dashed border-[#D8D2C7] rounded-xl p-5 text-center space-y-3 shadow-2xs">
                <div className="space-y-1">
                  {receiptHeader.trim() ? (
                    <p className="text-[10px] tracking-[0.16em] uppercase text-[#716D66] font-medium whitespace-pre-line">
                      {receiptHeader}
                    </p>
                  ) : (
                    <p className="text-[10px] tracking-[0.16em] uppercase text-[#A09A90] italic">
                      Text shown at top of receipt
                    </p>
                  )}
                  <h4 className="font-sans text-lg font-bold text-[#1A1A1A]">
                    {businessName || 'Hirbit Collection'}
                  </h4>
                  {tagline && <p className="text-[11px] text-[#59554F]">{tagline}</p>}
                  {address && <p className="text-[11px] text-[#716D66]">{address}</p>}
                  {phone && <p className="text-[11px] text-[#716D66] font-mono tabular-nums">{phone}</p>}
                </div>

                <div className="py-2 border-y border-dashed border-[#D8D2C7] text-[11px] text-left space-y-1">
                  <div className="flex justify-between text-[#716D66]">
                    <span>Receipt No:</span>
                    <span className="font-mono text-[#1A1A1A] font-medium">HIR-2026-SAMPLE</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#1A1A1A] font-medium">Sample Boutique Item × 1</span>
                    <span className="font-mono tabular-nums text-[#1A1A1A]">1,000.00 ETB</span>
                  </div>
                </div>

                <div className="text-[11px] space-y-1">
                  <div className="flex justify-between text-[#716D66]">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">1,000.00 ETB</span>
                  </div>
                  <div className="flex justify-between text-[#716D66]">
                    <span>VAT ({Math.round(Number(taxRate || 0) * 100)}%)</span>
                    <span className="font-mono tabular-nums">
                      {(1000 * Number(taxRate || 0)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-xs text-[#1A1A1A] pt-1 border-t border-dashed border-[#D8D2C7]">
                    <span>Total Paid</span>
                    <span className="font-mono tabular-nums">
                      {(1000 * (1 + Number(taxRate || 0))).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-dashed border-[#D8D2C7]">
                  {receiptFooter.trim() ? (
                    <p className="text-[10px] text-[#716D66] leading-relaxed whitespace-pre-line">
                      {receiptFooter}
                    </p>
                  ) : (
                    <p className="text-[10px] text-[#A09A90] italic">
                      Text shown at bottom of receipt
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {role === 'admin' && (
            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={isSaving}
                className="w-full sm:w-auto justify-center px-6 py-2.5 bg-[#1C4E3D] hover:bg-[#143B2E] text-white rounded-md text-xs font-medium uppercase tracking-wider flex items-center gap-2 transition-colors shadow-xs cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{isSaving ? 'Saving...' : 'SAVE CONFIGURATION'}</span>
              </button>
            </div>
          )}
        </form>
      )}

      {/* Section 4: Payment Channels, Ethiopian Bank/Wallet Directory & Manual Form (Admin Only) */}
      {role === 'admin' && (
        <div className="bg-white rounded-xl border border-[#E5E0D8] p-4 sm:p-6 shadow-xs space-y-5 text-xs">
          <div className="flex items-center gap-2 pb-2 border-b border-[#E5E0D8]">
            <CreditCard className="w-4 h-4 text-[#1C4E3D]" />
            <div>
              <h3 className="font-sans text-base font-semibold text-[#1A1A1A]">Payment Channels</h3>
              <p className="text-[11px] text-[#716D66]">
                Configure active cash, credit, mobile wallets, and Ethiopian bank channels available at POS checkout.
              </p>
            </div>
          </div>

          {channelFeedback && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{channelFeedback}</span>
            </div>
          )}

          {/* Active Payment Channels */}
          <div className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#716D66] block">
              Active Channels ({activeChannels.length})
            </span>
            <div className="divide-y divide-[#F0EDE8] border border-[#E5E0D8] rounded-xl overflow-hidden">
              {activeChannels.map(ch => (
                <div key={ch.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white hover:bg-[#FAF9F7]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-[#1A1A1A]">{ch.name}</span>
                      {Number(ch.is_default) === 1 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#EAF3EE] text-[#1C4E3D] border border-[#CBE2D6]">
                          default
                        </span>
                      )}
                      {Number(ch.ask_reference) === 1 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                          asks for a reference
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#716D66] mt-0.5">
                      {formatChannelKindLabel(ch.kind)}
                      {ch.provider && ch.provider !== ch.name ? ` · ${ch.provider}` : ''}
                      {ch.account_number && (
                        <span className="ml-2 font-mono tabular-nums text-[#1A1A1A]">
                          {usesMerchantNumber(ch.code) ? 'Merchant #' : 'Account #'} {ch.account_number}
                        </span>
                      )}
                    </p>
                  </div>

                  {Number(ch.is_default) !== 1 && (
                    <button
                      type="button"
                      onClick={() => handleToggleRetireChannel(ch)}
                      className="self-start sm:self-auto px-3 py-1 border border-[#E5E0D8] hover:border-red-300 text-red-600 rounded-md text-[11px] font-medium cursor-pointer transition-colors"
                    >
                      Retire
                    </button>
                  )}
                </div>
              ))}
            </div>

            {retiredChannels.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#716D66] block">
                  Retired Channels ({retiredChannels.length})
                </span>
                <div className="divide-y divide-[#F0EDE8] border border-[#E5E0D8] rounded-xl overflow-hidden bg-[#FAF9F7]">
                  {retiredChannels.map(ch => (
                    <div key={ch.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-[#716D66]">
                      <div>
                        <span className="font-medium text-[#59554F]">{ch.name}</span>
                        <span className="ml-2 text-[11px]">({formatChannelKindLabel(ch.kind)})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleRetireChannel(ch)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#E5E0D8] hover:border-[#1C4E3D] text-[#1C4E3D] rounded-md text-[11px] font-medium cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reactivate</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Add an Ethiopian bank or wallet */}
          <div className="space-y-3 pt-2 border-t border-[#E5E0D8]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="font-semibold text-[#1A1A1A]">Add an Ethiopian bank or wallet</h4>
                <p className="text-[11px] text-[#716D66]">
                  Click Add to enter your merchant or account number and enable it at POS checkout.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#8C8275] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search banks &amp; wallets..."
                  value={channelSearch}
                  onChange={e => setChannelSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-[#FAF9F7] border border-[#E5E0D8] rounded-lg text-xs focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>
            </div>

            <div className="divide-y divide-[#E5E0D8] border border-[#E5E0D8] rounded-xl overflow-hidden max-h-96 overflow-y-auto bg-[#FAF9F7]">
              {filteredDirectory.map(entry => {
                const matchedActive = activeChannels.find(
                  c =>
                    (c.code || '').toLowerCase() === entry.code.toLowerCase() ||
                    c.name.toLowerCase() === entry.name.toLowerCase()
                );
                const alreadyAdded = Boolean(matchedActive);
                const isExpanded = expandedDirectoryCode === entry.code;
                const numberLabel = getChannelNumberLabel(entry.code);

                return (
                  <div key={entry.code} className="bg-white transition-colors">
                    <div className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[#1A1A1A] truncate">{entry.name}</p>
                        <p className="text-[11px] text-[#716D66] truncate">
                          {formatChannelKindLabel(entry.kind)} · {entry.provider}
                        </p>
                      </div>

                      {alreadyAdded && !isExpanded ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-medium">
                            Already added
                          </span>
                          {!matchedActive?.account_number && (
                            <button
                              type="button"
                              onClick={() => handleOpenDirectoryRow(entry)}
                              className="px-2.5 py-1 rounded-md bg-white border border-[#E5E0D8] hover:border-[#1C4E3D] text-[#1C4E3D] text-[11px] font-medium cursor-pointer"
                            >
                              Add number
                            </button>
                          )}
                        </div>
                      ) : isExpanded ? (
                        <button
                          type="button"
                          onClick={handleCancelDirectoryRow}
                          className="px-3 py-1 rounded-md bg-white border border-[#E5E0D8] hover:border-[#1A1A1A] text-[#59554F] text-[11px] font-medium cursor-pointer shrink-0"
                        >
                          Cancel
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isSavingChannel}
                          onClick={() => handleOpenDirectoryRow(entry)}
                          className="px-3 py-1 rounded-md bg-white border border-[#E5E0D8] hover:border-[#1C4E3D] hover:bg-[#EAF3EE] text-[#1C4E3D] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add</span>
                        </button>
                      )}
                    </div>

                    {isExpanded && (
                      <form
                        onSubmit={e => handleSubmitDirectoryChannel(e, entry)}
                        className="px-4 pb-3.5 pt-2 bg-[#FAF9F7] border-t border-[#F0EDE8] space-y-2"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <div className="flex-1">
                            <label className="sr-only">{numberLabel}</label>
                            <input
                              type="text"
                              autoFocus
                              placeholder={numberLabel}
                              value={directoryNumberInput}
                              onChange={e => {
                                setDirectoryNumberInput(e.target.value);
                                if (directoryInlineError) setDirectoryInlineError(null);
                              }}
                              className="w-full px-3 py-2 bg-white border border-[#E5E0D8] rounded-lg text-xs font-mono tabular-nums focus:outline-none focus:border-[#1C4E3D]"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={isSavingChannel}
                            className="w-full sm:w-auto justify-center px-4 py-2 bg-[#1C4E3D] hover:bg-[#143B2E] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            <span>{isSavingChannel ? 'Saving...' : `Add ${entry.provider}`}</span>
                          </button>
                        </div>
                        {directoryInlineError && (
                          <p className="text-[11px] text-red-600">{directoryInlineError}</p>
                        )}
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Or add one by hand */}
          <form onSubmit={handleAddManualChannel} className="space-y-3 pt-3 border-t border-[#E5E0D8]">
            <h4 className="font-semibold text-[#1A1A1A]">Or add one by hand</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[#59554F] font-medium mb-1">Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sample CBE account"
                  value={manualChannelName}
                  onChange={e => setManualChannelName(e.target.value)}
                  className="w-full p-2 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>
              <div>
                <label className="block text-[#59554F] font-medium mb-1">Kind</label>
                <select
                  value={manualChannelKind}
                  onChange={e => setManualChannelKind(e.target.value as any)}
                  className="w-full p-2 border border-[#E5E0D8] rounded bg-white focus:outline-none focus:border-[#1C4E3D]"
                >
                  <option value="bank_account">Bank account</option>
                  <option value="mobile_wallet">Mobile wallet</option>
                  <option value="card">Card / POS</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-[#59554F] font-medium mb-1">Account or till number</label>
                <input
                  type="text"
                  placeholder="e.g. 1000123456789"
                  value={manualChannelAccount}
                  onChange={e => setManualChannelAccount(e.target.value)}
                  className="w-full p-2 border border-[#E5E0D8] rounded font-mono focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={manualChannelAskRef}
                  onChange={e => setManualChannelAskRef(e.target.checked)}
                  className="w-4 h-4 rounded border-[#D8D2C7] text-[#1C4E3D] focus:ring-0 cursor-pointer"
                />
                <span className="font-medium text-[#1A1A1A]">Ask the cashier for a reference</span>
              </label>

              <button
                type="submit"
                disabled={isSavingChannel || !manualChannelName.trim()}
                className="w-full sm:w-auto justify-center px-4 py-2 bg-[#1C4E3D] hover:bg-[#143B2E] text-white rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add channel</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Section 5: Data Backup & Full Store Restore (Admin Only) */}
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
