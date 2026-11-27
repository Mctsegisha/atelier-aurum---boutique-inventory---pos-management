import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../api.ts';
import { StoreAsset } from '../types.ts';
import { formatCurrency } from '../lib/currency.ts';
import { SkeletonTableRows } from '../components/common/SkeletonLoader.tsx';
import {
  Plus,
  Search,
  Monitor,
  Edit2,
  Trash2,
  X,
  AlertCircle,
  CheckCircle2,
  Wrench,
  Archive
} from 'lucide-react';

const ASSET_CATEGORIES = [
  'POS & IT Equipment',
  'Store Fixtures & Display',
  'Furniture & Seating',
  'Security & Surveillance',
  'Lighting & Electrical',
  'Appliances',
  'Other'
];

export function AssetsView() {
  const { role } = useAuth();
  const [assets, setAssets] = useState<StoreAsset[]>([]);
  const [summary, setSummary] = useState({
    total_count: 0,
    total_purchase_value: 0,
    total_current_value: 0,
    active_count: 0,
    maintenance_count: 0
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Modal state
  const [showModal, setShowModal] = useState<boolean>(false);
  const [editingAsset, setEditingAsset] = useState<StoreAsset | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Form fields
  const [assetTag, setAssetTag] = useState<string>('');
  const [name, setName] = useState<string>('');
  const [category, setCategory] = useState<string>(ASSET_CATEGORIES[0]);
  const [serialNumber, setSerialNumber] = useState<string>('');
  const [purchaseDate, setPurchaseDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [purchaseCost, setPurchaseCost] = useState<string>('');
  const [currentValue, setCurrentValue] = useState<string>('');
  const [condition, setCondition] = useState<'new' | 'good' | 'fair' | 'needs_repair' | 'retired'>('good');
  const [location, setLocation] = useState<string>('Main Floor');
  const [assignedTo, setAssignedTo] = useState<string>('');
  const [status, setStatus] = useState<'active' | 'maintenance' | 'disposed'>('active');
  const [notes, setNotes] = useState<string>('');

  useEffect(() => {
    loadAssets();
  }, [categoryFilter, statusFilter]);

  const loadAssets = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.getAssets({
        category: categoryFilter !== 'all' ? categoryFilter : undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined
      });
      setAssets(res.assets || []);
      if (res.summary) setSummary(res.summary);
    } catch (err: any) {
      console.error('[AssetsView loadAssets]', err);
      setErrorMsg(err.message || 'Failed to load registered assets');
    } finally {
      setIsLoading(false);
    }
  };

  const openCreateModal = () => {
    setEditingAsset(null);
    setAssetTag('');
    setName('');
    setCategory(ASSET_CATEGORIES[0]);
    setSerialNumber('');
    setPurchaseDate(new Date().toISOString().split('T')[0]);
    setPurchaseCost('');
    setCurrentValue('');
    setCondition('good');
    setLocation('Main Floor');
    setAssignedTo('');
    setStatus('active');
    setNotes('');
    setShowModal(true);
  };

  const openEditModal = (asset: StoreAsset) => {
    setEditingAsset(asset);
    setAssetTag(asset.asset_tag);
    setName(asset.name);
    setCategory(asset.category);
    setSerialNumber(asset.serial_number || '');
    setPurchaseDate(asset.purchase_date || '');
    setPurchaseCost(String(asset.purchase_cost ?? 0));
    setCurrentValue(asset.current_value !== null && asset.current_value !== undefined ? String(asset.current_value) : '');
    setCondition(asset.condition);
    setLocation(asset.location || '');
    setAssignedTo(asset.assigned_to || '');
    setStatus(asset.status);
    setNotes(asset.notes || '');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSubmitting(true);
    try {
      const payload = {
        asset_tag: assetTag.trim() || undefined,
        name: name.trim(),
        category,
        serial_number: serialNumber.trim() || null,
        purchase_date: purchaseDate || null,
        purchase_cost: Number(purchaseCost || 0),
        current_value: currentValue !== '' ? Number(currentValue) : Number(purchaseCost || 0),
        condition,
        location: location.trim() || null,
        assigned_to: assignedTo.trim() || null,
        status,
        notes: notes.trim() || null
      };

      if (editingAsset) {
        await api.updateAsset(editingAsset.id, payload);
      } else {
        await api.createAsset(payload);
      }

      setShowModal(false);
      await loadAssets();
    } catch (err: any) {
      alert(err.message || 'Failed to save asset');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (asset: StoreAsset) => {
    if (!confirm(`Delete registered asset "${asset.name}" (${asset.asset_tag})?`)) return;
    try {
      await api.deleteAsset(asset.id);
      await loadAssets();
    } catch (err: any) {
      alert(err.message || 'Failed to delete asset');
    }
  };

  const filteredAssets = assets.filter(a => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      a.name.toLowerCase().includes(q) ||
      a.asset_tag.toLowerCase().includes(q) ||
      (a.serial_number || '').toLowerCase().includes(q) ||
      (a.location || '').toLowerCase().includes(q) ||
      (a.assigned_to || '').toLowerCase().includes(q)
    );
  });

  const getStatusBadge = (st: string) => {
    if (st === 'active') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (st === 'maintenance') return 'bg-amber-50 text-amber-700 border-amber-200';
    return 'bg-gray-100 text-gray-600 border-gray-200';
  };

  const getConditionLabel = (c: string) => {
    const map: Record<string, string> = {
      new: 'New',
      good: 'Good',
      fair: 'Fair',
      needs_repair: 'Needs Repair',
      retired: 'Retired'
    };
    return map[c] || c;
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full space-y-5 sm:space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-gray-200">
        <div>
          <span className="text-[11px] uppercase tracking-wider text-[#B89B65] font-semibold">
            Fixed Assets & Equipment Ledger
          </span>
          <h1 className="text-2xl font-bold text-gray-900 mt-0.5 tracking-tight">Asset Registration</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Register and track store equipment, POS hardware, fixtures, and physical assets.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="w-full sm:w-auto justify-center px-4 py-2 bg-[#234233] hover:bg-[#1A3327] text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Register Asset</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            onClick={loadAssets}
            className="text-xs font-semibold underline text-red-800 hover:text-red-900 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-white rounded-xl border border-gray-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-500 font-medium">Registered Assets</span>
            <Monitor className="w-4 h-4 text-[#234233]" />
          </div>
          <p className="text-2xl font-bold font-mono text-gray-900 mt-2 tabular-nums">
            {summary.total_count}
          </p>
          <span className="text-[11px] text-gray-400 mt-1 block">Total equipment & fixtures</span>
        </div>

        <div className="p-5 bg-white rounded-xl border border-gray-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-500 font-medium">Total Asset Value</span>
            <Archive className="w-4 h-4 text-[#B89B65]" />
          </div>
          <p className="text-2xl font-bold font-mono text-gray-900 mt-2 tabular-nums">
            {formatCurrency(summary.total_purchase_value)}
          </p>
          <span className="text-[11px] text-gray-400 mt-1 block">Original acquisition cost</span>
        </div>

        <div className="p-5 bg-white rounded-xl border border-gray-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-500 font-medium">Active in Store</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold font-mono text-gray-900 mt-2 tabular-nums">
            {summary.active_count}
          </p>
          <span className="text-[11px] text-gray-400 mt-1 block">Operational assets</span>
        </div>

        <div className="p-5 bg-white rounded-xl border border-gray-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-500 font-medium">Maintenance / Repair</span>
            <Wrench className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold font-mono text-gray-900 mt-2 tabular-nums">
            {summary.maintenance_count}
          </p>
          <span className="text-[11px] text-gray-400 mt-1 block">Flagged for attention</span>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by asset name, tag (AST-...), serial #, or location..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-white border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-[#234233]"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={e => setCategoryFilter(e.target.value)}
          className="bg-white border border-gray-200 rounded-lg text-xs px-3 py-2 focus:outline-none"
        >
          <option value="all">All Categories</option>
          {ASSET_CATEGORIES.map(c => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="bg-white border border-gray-200 rounded-lg text-xs px-3 py-2 focus:outline-none"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="maintenance">Maintenance</option>
          <option value="disposed">Disposed</option>
        </select>
      </div>

      {/* Assets Table */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs divide-y divide-gray-100">
            <thead className="bg-[#FAF9F7] text-gray-500 uppercase tracking-wider text-[10px] font-semibold">
              <tr>
                <th className="py-3 px-4">Asset Tag</th>
                <th className="py-3 px-4">Asset Name</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4">Condition</th>
                <th className="py-3 px-4">Purchase Cost</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <SkeletonTableRows cols={8} rows={6} />
              ) : filteredAssets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center text-gray-400 text-xs">
                    No registered assets found. Click &ldquo;Register Asset&rdquo; to add store equipment or fixtures.
                  </td>
                </tr>
              ) : (
                filteredAssets.map(a => (
                  <tr key={a.id} className="hover:bg-gray-50/60 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-medium text-gray-700 whitespace-nowrap">
                      {a.asset_tag}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-gray-900">{a.name}</p>
                      {a.serial_number && (
                        <span className="text-[11px] font-mono text-gray-400">SN: {a.serial_number}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 text-[11px]">
                        {a.category}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-gray-600">
                      <span>{a.location || '—'}</span>
                      {a.assigned_to && (
                        <span className="block text-[11px] text-gray-400">Assigned: {a.assigned_to}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-gray-700">
                      {getConditionLabel(a.condition)}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-semibold text-gray-900 tabular-nums whitespace-nowrap">
                      {formatCurrency(a.purchase_cost)}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold capitalize ${getStatusBadge(a.status)}`}>
                        {a.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => openEditModal(a)}
                          className="p-1.5 text-gray-500 hover:text-gray-900 hover:bg-gray-100 rounded transition-colors cursor-pointer"
                          title="Edit Asset"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {role === 'admin' && (
                          <button
                            onClick={() => handleDelete(a)}
                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                            title="Delete Asset"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Register / Edit Asset Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl border border-gray-200 max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">
                {editingAsset ? `Edit Asset (${editingAsset.asset_tag})` : 'Register Store Asset'}
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-700 font-medium mb-1">Asset Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Epson POS Thermal Printer"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    className="w-full p-2.5 border border-gray-200 rounded-lg focus:outline-none focus:border-[#234233]"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-medium mb-1">Asset Tag (Auto if blank)</label>
                  <input
                    type="text"
                    placeholder="e.g. AST-2026-0001"
                    value={assetTag}
                    onChange={e => setAssetTag(e.target.value)}
                    className="w-full p-2.5 border border-gray-200 rounded-lg font-mono focus:outline-none focus:border-[#234233]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-700 font-medium mb-1">Category *</label>
                  <select
                    value={category}
                    onChange={e => setCategory(e.target.value)}
                    className="w-full p-2.5 border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-[#234233]"
                  >
                    {ASSET_CATEGORIES.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-gray-700 font-medium mb-1">Serial Number</label>
                  <input
                    type="text"
                    placeholder="Optional manufacturer SN"
                    value={serialNumber}
                    onChange={e => setSerialNumber(e.target.value)}
                    className="w-full p-2.5 border border-gray-200 rounded-lg font-mono focus:outline-none focus:border-[#234233]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-gray-700 font-medium mb-1">Purchase Cost (ETB) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    placeholder="0.00"
                    value={purchaseCost}
                    onChange={e => setPurchaseCost(e.target.value)}
                    className="w-full p-2.5 border border-gray-200 rounded-lg font-mono focus:outline-none focus:border-[#234233]"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-medium mb-1">Current Value (ETB)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Optional"
                    value={currentValue}
                    onChange={e => setCurrentValue(e.target.value)}
                    className="w-full p-2.5 border border-gray-200 rounded-lg font-mono focus:outline-none focus:border-[#234233]"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-medium mb-1">Purchase Date</label>
                  <input
                    type="date"
                    value={purchaseDate}
                    onChange={e => setPurchaseDate(e.target.value)}
                    className="w-full p-2.5 border border-gray-200 rounded-lg focus:outline-none focus:border-[#234233]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-700 font-medium mb-1">Condition</label>
                  <select
                    value={condition}
                    onChange={e => setCondition(e.target.value as any)}
                    className="w-full p-2.5 border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-[#234233]"
                  >
                    <option value="new">New</option>
                    <option value="good">Good</option>
                    <option value="fair">Fair</option>
                    <option value="needs_repair">Needs Repair</option>
                    <option value="retired">Retired</option>
                  </select>
                </div>
                <div>
                  <label className="block text-gray-700 font-medium mb-1">Status</label>
                  <select
                    value={status}
                    onChange={e => setStatus(e.target.value as any)}
                    className="w-full p-2.5 border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-[#234233]"
                  >
                    <option value="active">Active</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="disposed">Disposed</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-700 font-medium mb-1">Location</label>
                  <input
                    type="text"
                    placeholder="e.g. Checkout Counter, Main Floor"
                    value={location}
                    onChange={e => setLocation(e.target.value)}
                    className="w-full p-2.5 border border-gray-200 rounded-lg focus:outline-none focus:border-[#234233]"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-medium mb-1">Assigned To</label>
                  <input
                    type="text"
                    placeholder="Staff name or department"
                    value={assignedTo}
                    onChange={e => setAssignedTo(e.target.value)}
                    className="w-full p-2.5 border border-gray-200 rounded-lg focus:outline-none focus:border-[#234233]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-700 font-medium mb-1">Notes</label>
                <textarea
                  rows={2}
                  placeholder="Warranty info, vendor details, or maintenance notes..."
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  className="w-full p-2.5 border border-gray-200 rounded-lg focus:outline-none focus:border-[#234233]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-gray-200 rounded-lg hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-[#234233] hover:bg-[#1A3327] text-white rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Saving...' : editingAsset ? 'Update Asset' : 'Register Asset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
