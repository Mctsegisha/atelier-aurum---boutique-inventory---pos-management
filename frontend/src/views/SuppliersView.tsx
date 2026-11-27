import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../api.ts';
import { Supplier, PurchaseOrder, Product } from '../types.ts';
import { formatCurrency } from '../lib/currency.ts';
import {
  Truck,
  Plus,
  PackageCheck,
  Search,
  CheckCircle2,
  Clock,
  Phone,
  Mail,
  MapPin,
  Calendar,
  X,
  Send,
  Trash2,
  ExternalLink
} from 'lucide-react';

export function SuppliersView() {
  const { role } = useAuth();
  const [activeTab, setActiveTab] = useState<'suppliers' | 'orders'>('suppliers');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Modal Add Supplier
  const [showAddSupplierModal, setShowAddSupplierModal] = useState<boolean>(false);
  const [companyName, setCompanyName] = useState<string>('');
  const [contactPerson, setContactPerson] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [address, setAddress] = useState<string>('');
  const [productsSupplied, setProductsSupplied] = useState<string>('');

  // Modal Add Purchase Order
  const [showAddPoModal, setShowAddPoModal] = useState<boolean>(false);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [poNotes, setPoNotes] = useState<string>('');
  const [poItems, setPoItems] = useState<{
    is_custom: boolean;
    variant_id: string;
    item_name: string;
    item_sku: string;
    quantity_ordered: number;
    unit_cost: number;
  }[]>([]);

  // Modal Send Email to Supplier
  const [showEmailModal, setShowEmailModal] = useState<boolean>(false);
  const [emailPo, setEmailPo] = useState<PurchaseOrder | null>(null);
  const [emailTo, setEmailTo] = useState<string>('');
  const [emailSubject, setEmailSubject] = useState<string>('');
  const [emailBody, setEmailBody] = useState<string>('');
  const [isSendingEmail, setIsSendingEmail] = useState<boolean>(false);
  const [emailSuccessInfo, setEmailSuccessInfo] = useState<{ message: string; mailtoUrl: string } | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [sups, pos, prods] = await Promise.all([
        api.getSuppliers(),
        api.getPurchaseOrders(),
        api.getProducts()
      ]);
      setSuppliers(sups);
      setOrders(pos);
      setProducts(prods);

      if (sups.length > 0 && !selectedSupplierId) {
        setSelectedSupplierId(sups[0].id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) return;

    try {
      await api.createSupplier({
        company_name: companyName.trim(),
        contact_person: contactPerson.trim() || undefined,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        address: address.trim() || undefined,
        products_supplied: productsSupplied.trim() || undefined
      });
      setShowAddSupplierModal(false);
      setCompanyName('');
      setContactPerson('');
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to save supplier');
    }
  };

  const buildEmailBodyForPo = (po: PurchaseOrder) => {
    const lines = (po.items || []).map((it, idx) => {
      const label = it.is_custom
        ? `${it.item_name || 'Custom Item'}${it.item_sku ? ` (${it.item_sku})` : ''} [Custom]`
        : `${it.product_name || 'Product'} - ${it.variant_sku || it.variant_id || ''} (${it.size || ''} ${it.color || ''})`.trim();
      return `${idx + 1}. ${label} | Qty: ${it.quantity_ordered} | Unit Cost: ${formatCurrency(it.unit_cost)} | Subtotal: ${formatCurrency(it.total_cost)}`;
    });

    return [
      `Dear ${po.supplier_name || 'Supplier'},`,
      ``,
      `Please find our Purchase Order ${po.order_number} from Hirbit Collection:`,
      ``,
      lines.length > 0 ? lines.join('\n') : `Total Order Amount: ${formatCurrency(po.total_cost)}`,
      ``,
      `Total Order Cost: ${formatCurrency(po.total_cost)}`,
      po.notes ? `Delivery / Order Notes: ${po.notes}` : '',
      ``,
      `Kindly confirm receipt and expected dispatch date.`,
      ``,
      `Best regards,`,
      `Hirbit Collection · Hawassa Piyassa Mall`
    ]
      .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
      .join('\n');
  };

  const openSendEmailModal = (po: PurchaseOrder) => {
    const sup = suppliers.find(s => s.id === po.supplier_id);
    setEmailPo(po);
    setEmailTo(po.email_recipient || po.supplier_email || sup?.email || '');
    setEmailSubject(`Purchase Order ${po.order_number} — Hirbit Collection`);
    setEmailBody(buildEmailBodyForPo(po));
    setEmailSuccessInfo(null);
    setShowEmailModal(true);
  };

  const submitCreatePo = async (andSendEmail = false) => {
    if (!selectedSupplierId || poItems.length === 0) {
      alert('Please select a supplier and add at least one line item.');
      return;
    }

    for (const it of poItems) {
      if (it.is_custom && !it.item_name.trim()) {
        alert('Please enter a name for all custom/uncatalogued line items.');
        return;
      }
      if (!it.is_custom && !it.variant_id) {
        alert('Please select a product variant for catalog line items.');
        return;
      }
    }

    try {
      const created = await api.createPurchaseOrder({
        supplier_id: selectedSupplierId,
        notes: poNotes,
        items: poItems.map(it => ({
          is_custom: it.is_custom,
          variant_id: it.is_custom ? null : it.variant_id,
          item_name: it.is_custom ? it.item_name.trim() : null,
          item_sku: it.is_custom ? it.item_sku.trim() || null : null,
          quantity_ordered: it.quantity_ordered,
          unit_cost: it.unit_cost
        }))
      });
      setShowAddPoModal(false);
      setPoNotes('');
      setPoItems([]);
      const [, pos] = await Promise.all([loadData(), api.getPurchaseOrders()]);
      if (andSendEmail && created?.id) {
        const createdPo = pos.find((p: PurchaseOrder) => p.id === created.id);
        if (createdPo) {
          openSendEmailModal(createdPo);
        }
      }
    } catch (err: any) {
      alert(err.message || 'Failed to create purchase order');
    }
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitCreatePo(false);
  };

  const handleSendPoEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailPo || !emailTo.trim()) return;
    setIsSendingEmail(true);
    try {
      const res = await api.sendPurchaseOrderEmail(emailPo.id, {
        to_email: emailTo.trim(),
        subject: emailSubject.trim(),
        message: emailBody
      });
      setEmailSuccessInfo({
        message: res.message,
        mailtoUrl: res.mailto_url
      });
      await loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to send purchase order email');
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleReceivePo = async (poId: string, orderNumber: string) => {
    if (!confirm(`Verify delivery and receive stock for Purchase Order ${orderNumber}? This will auto-update inventory levels.`)) return;

    try {
      await api.receivePurchaseOrder(poId);
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to receive purchase order');
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 sm:pb-6 border-b border-[#E5E0D8]">
        <div>
          <span className="text-xs uppercase tracking-widest text-[#B89B65] font-medium">
            Supply Chain & Product Vendors
          </span>
          <h1 className="text-2xl sm:text-3xl font-sans font-medium text-[#1A1A1A] mt-1">Suppliers & Purchase Orders</h1>
          <p className="text-xs text-[#716D66] mt-1">
            Manage product vendors, wholesale suppliers, purchase orders, and stock delivery intake.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {activeTab === 'suppliers' ? (
            <button
              onClick={() => setShowAddSupplierModal(true)}
              className="w-full sm:w-auto justify-center px-4 py-2 bg-[#1A1A1A] text-white hover:bg-[#B89B65] rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Supplier</span>
            </button>
          ) : (
            <button
              onClick={() => {
                // Initialize default item
                const allVars = products.flatMap(p => p.variants || []);
                if (allVars.length > 0) {
                  setPoItems([{
                    is_custom: false,
                    variant_id: allVars[0].id,
                    item_name: '',
                    item_sku: '',
                    quantity_ordered: 10,
                    unit_cost: Number(allVars[0].purchase_price || 150)
                  }]);
                } else {
                  setPoItems([{
                    is_custom: true,
                    variant_id: '',
                    item_name: '',
                    item_sku: '',
                    quantity_ordered: 1,
                    unit_cost: 0
                  }]);
                }
                setShowAddPoModal(true);
              }}
              className="w-full sm:w-auto justify-center px-4 py-2 bg-[#1A1A1A] text-white hover:bg-[#B89B65] rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Purchase Order</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[#E5E0D8]">
        <button
          onClick={() => setActiveTab('suppliers')}
          className={`pb-3 text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer border-b-2 -mb-px ${
            activeTab === 'suppliers'
              ? 'border-[#1A1A1A] text-[#1A1A1A]'
              : 'border-transparent text-[#716D66] hover:text-[#1A1A1A]'
          }`}
        >
          Suppliers ({suppliers.length})
        </button>
        <button
          onClick={() => setActiveTab('orders')}
          className={`pb-3 text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer border-b-2 -mb-px ${
            activeTab === 'orders'
              ? 'border-[#1A1A1A] text-[#1A1A1A]'
              : 'border-transparent text-[#716D66] hover:text-[#1A1A1A]'
          }`}
        >
          Purchase Orders ({orders.length})
        </button>
      </div>

      {/* TAB 1: Suppliers List */}
      {activeTab === 'suppliers' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {suppliers.map(s => (
            <div key={s.id} className="p-5 bg-white rounded-xl border border-[#E5E0D8] shadow-xs flex flex-col justify-between space-y-4">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-[#B89B65] font-medium block">
                  Artisan Partner
                </span>
                <h4 className="font-sans font-semibold text-lg text-[#1A1A1A] mt-0.5">{s.company_name}</h4>
                <p className="text-xs text-[#59554F] font-medium mt-1">Contact: {s.contact_person || 'Representative'}</p>

                <div className="mt-3 space-y-1.5 text-xs text-[#716D66]">
                  {s.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5" />
                      <span>{s.phone}</span>
                    </div>
                  )}
                  {s.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5" />
                      <span>{s.email}</span>
                    </div>
                  )}
                  {s.address && (
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5" />
                      <span className="truncate">{s.address}</span>
                    </div>
                  )}
                </div>

                {s.products_supplied && (
                  <p className="text-[11px] text-[#716D66] bg-[#F9F8F6] p-2 rounded border border-[#E5E0D8] mt-3">
                    {s.products_supplied}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-[#F0EDE8] flex items-center justify-between text-xs">
                <span className="text-[#716D66]">{s.product_count || 0} Catalog items</span>
                <span className="font-medium text-[#1A1A1A] tabular-nums">
                  Balance: {formatCurrency(s.balance_due)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: Purchase Orders */}
      {activeTab === 'orders' && (
        <div className="bg-white border border-[#E5E0D8] rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs divide-y divide-[#E5E0D8]">
              <thead className="bg-[#F9F8F6] text-[#716D66] uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">PO Number</th>
                  <th className="py-3 px-4">Supplier</th>
                  <th className="py-3 px-4">Created Date</th>
                  <th className="py-3 px-4">Total Cost</th>
                  <th className="py-3 px-4">Items Count</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EDE8]">
                {orders.map(po => (
                  <tr key={po.id} className="hover:bg-[#F9F8F6]/60 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-medium text-[#1A1A1A]">
                      {po.order_number}
                    </td>
                    <td className="py-3.5 px-4 font-sans font-semibold text-sm text-[#1A1A1A]">
                      {po.supplier_name}
                    </td>
                    <td className="py-3.5 px-4 text-[#716D66]">
                      {new Date(po.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-[#1A1A1A] tabular-nums">
                      {formatCurrency(po.total_cost)}
                    </td>
                    <td className="py-3.5 px-4 text-[#716D66]">
                      {po.item_count || 1} lines
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-col items-start gap-1">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded capitalize ${
                          po.status === 'received'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}>
                          {po.status}
                        </span>
                        {po.email_sent_at && (
                          <span className="text-[10px] text-emerald-700 flex items-center gap-1" title={`Emailed to ${po.email_recipient || 'supplier'}`}>
                            <Mail className="w-3 h-3" />
                            <span>Emailed</span>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openSendEmailModal(po)}
                          className="px-2.5 py-1 border border-[#E5E0D8] bg-white hover:border-[#B89B65] hover:text-[#1A1A1A] text-[#59554F] rounded text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                          title="Send Purchase Order Email to Supplier"
                        >
                          <Send className="w-3 h-3" />
                          <span>{po.email_sent_at ? 'Resend Email' : 'Send Email'}</span>
                        </button>
                        {po.status === 'pending' && (
                          <button
                            onClick={() => handleReceivePo(po.id, po.order_number)}
                            className="px-3 py-1 bg-[#1A1A1A] hover:bg-[#B89B65] text-white rounded text-xs font-medium transition-colors cursor-pointer"
                          >
                            Receive Stock
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: Add Supplier                                           */}
      {/* ============================================================== */}
      {showAddSupplierModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl border border-[#E5E0D8] max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
              <h3 className="font-sans text-lg font-semibold text-[#1A1A1A]">Add Artisan Supplier</h3>
              <button onClick={() => setShowAddSupplierModal(false)} className="text-[#716D66] hover:text-[#1A1A1A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSupplier} className="space-y-3 text-xs">
              <div>
                <label className="block text-[#59554F] font-medium mb-1">Company / Mill Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Biella Woolen Mills SPA"
                  value={companyName}
                  onChange={e => setCompanyName(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
                />
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">Contact Person</label>
                <input
                  type="text"
                  placeholder="e.g. Alessandro Moretti"
                  value={contactPerson}
                  onChange={e => setContactPerson(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#59554F] font-medium mb-1">Phone</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
                  />
                </div>
                <div>
                  <label className="block text-[#59554F] font-medium mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">Mill Location / Address</label>
                <input
                  type="text"
                  placeholder="Via Roma 10, Biella, Italy"
                  value={address}
                  onChange={e => setAddress(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
                />
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">Materials / Products Supplied</label>
                <input
                  type="text"
                  placeholder="e.g. 100% Super 150s Merino Wool fabrics, silk linings"
                  value={productsSupplied}
                  onChange={e => setProductsSupplied(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E0D8]">
                <button
                  type="button"
                  onClick={() => setShowAddSupplierModal(false)}
                  className="px-4 py-2 border border-[#E5E0D8] rounded hover:bg-[#F9F8F6] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#1A1A1A] hover:bg-[#B89B65] text-white rounded font-medium transition-colors cursor-pointer"
                >
                  Save Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: New Purchase Order                                      */}
      {/* ============================================================== */}
      {showAddPoModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl border border-[#E5E0D8] max-w-2xl w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
              <h3 className="font-sans text-lg font-semibold text-[#1A1A1A]">Create Purchase Order</h3>
              <button onClick={() => setShowAddPoModal(false)} className="text-[#716D66] hover:text-[#1A1A1A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePo} className="space-y-4 text-xs">
              <div>
                <label className="block text-[#59554F] font-medium mb-1">Select Supplier *</label>
                <select
                  value={selectedSupplierId}
                  onChange={e => setSelectedSupplierId(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none"
                >
                  {suppliers.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.company_name} {s.email ? `(${s.email})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">Order Notes / Delivery Terms</label>
                <input
                  type="text"
                  placeholder="e.g. Net 30 terms, courier delivery to flagship loading dock"
                  value={poNotes}
                  onChange={e => setPoNotes(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none"
                />
              </div>

              {/* Items Line */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#1A1A1A]">Order Line Items</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const allVars = products.flatMap(p => p.variants || []);
                        setPoItems(prev => [
                          ...prev,
                          {
                            is_custom: false,
                            variant_id: allVars[0]?.id || '',
                            item_name: '',
                            item_sku: '',
                            quantity_ordered: 1,
                            unit_cost: Number(allVars[0]?.purchase_price || 0)
                          }
                        ]);
                      }}
                      className="px-2.5 py-1 bg-[#F9F8F6] hover:bg-[#EFECE6] border border-[#E5E0D8] rounded text-[11px] font-medium text-[#1A1A1A] cursor-pointer"
                    >
                      + Catalog Item
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPoItems(prev => [
                          ...prev,
                          {
                            is_custom: true,
                            variant_id: '',
                            item_name: '',
                            item_sku: '',
                            quantity_ordered: 1,
                            unit_cost: 0
                          }
                        ])
                      }
                      className="px-2.5 py-1 bg-[#FAF5EB] hover:bg-[#F3E8D2] border border-[#B89B65]/40 rounded text-[11px] font-medium text-[#7C5F2A] cursor-pointer"
                    >
                      + Custom / Uncatalogued Item
                    </button>
                  </div>
                </div>

                {poItems.map((item, idx) => (
                  <div key={idx} className="p-3 bg-[#F9F8F6] border border-[#E5E0D8] rounded space-y-2 relative">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded ${
                        item.is_custom
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-gray-100 text-gray-700 border border-gray-200'
                      }`}>
                        {item.is_custom ? 'Custom / Uncatalogued Item' : 'Catalog Item'}
                      </span>
                      {poItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setPoItems(prev => prev.filter((_, i) => i !== idx))}
                          className="text-gray-400 hover:text-red-600 cursor-pointer"
                          title="Remove line item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {item.is_custom ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[#716D66] mb-1">Custom Item Name *</label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. Custom Gold Perfume Atomizer"
                            value={item.item_name}
                            onChange={e => {
                              const val = e.target.value;
                              setPoItems(prev => prev.map((it, i) => i === idx ? { ...it, item_name: val } : it));
                            }}
                            className="w-full p-1.5 bg-white border border-[#E5E0D8] rounded text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#716D66] mb-1">Reference / SKU (Optional)</label>
                          <input
                            type="text"
                            placeholder="e.g. SUP-REF-01"
                            value={item.item_sku}
                            onChange={e => {
                              const val = e.target.value;
                              setPoItems(prev => prev.map((it, i) => i === idx ? { ...it, item_sku: val } : it));
                            }}
                            className="w-full p-1.5 bg-white border border-[#E5E0D8] rounded text-xs font-mono"
                          />
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] text-[#716D66] mb-1">Catalog Variant</label>
                        <select
                          value={item.variant_id}
                          onChange={e => {
                            const val = e.target.value;
                            setPoItems(prev => prev.map((it, i) => i === idx ? { ...it, variant_id: val } : it));
                          }}
                          className="w-full p-1.5 bg-white border border-[#E5E0D8] rounded text-xs"
                        >
                          {products.flatMap(p => (p.variants || []).map(v => ({ ...v, productName: p.name }))).map(v => (
                            <option key={v.id} value={v.id}>
                              {v.productName} — {v.sku} ({v.size} · {v.color})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] text-[#716D66] mb-0.5">Quantity</label>
                        <input
                          type="number"
                          min="1"
                          value={item.quantity_ordered}
                          onChange={e => {
                            const val = Number(e.target.value);
                            setPoItems(prev => prev.map((it, i) => i === idx ? { ...it, quantity_ordered: val } : it));
                          }}
                          className="w-full p-1.5 bg-white border border-[#E5E0D8] rounded text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#716D66] mb-0.5">Unit Cost (ETB)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.unit_cost}
                          onChange={e => {
                            const val = Number(e.target.value);
                            setPoItems(prev => prev.map((it, i) => i === idx ? { ...it, unit_cost: val } : it));
                          }}
                          className="w-full p-1.5 bg-white border border-[#E5E0D8] rounded text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#716D66] mb-0.5">Line Total</label>
                        <div className="p-1.5 bg-white border border-[#E5E0D8] rounded text-xs font-mono font-semibold text-[#1A1A1A] tabular-nums">
                          {formatCurrency(item.quantity_ordered * item.unit_cost)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}

                <div className="flex justify-between items-center pt-2 px-1 text-xs">
                  <span className="text-[#716D66]">Estimated Order Total ({poItems.length} line{poItems.length === 1 ? '' : 's'})</span>
                  <span className="font-mono font-bold text-sm text-[#1A1A1A] tabular-nums">
                    {formatCurrency(poItems.reduce((sum, it) => sum + it.quantity_ordered * it.unit_cost, 0))}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[#E5E0D8]">
                <button
                  type="button"
                  onClick={() => setShowAddPoModal(false)}
                  className="px-4 py-2 border border-[#E5E0D8] rounded hover:bg-[#F9F8F6] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#1A1A1A] hover:bg-[#333] text-white rounded font-medium transition-colors cursor-pointer"
                >
                  Issue Purchase Order
                </button>
                <button
                  type="button"
                  onClick={() => submitCreatePo(true)}
                  className="px-4 py-2 bg-[#234233] hover:bg-[#1A3327] text-white rounded font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Issue & Send Email</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: Send Email to Supplier                                  */}
      {/* ============================================================== */}
      {showEmailModal && emailPo && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl border border-[#E5E0D8] max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#B89B65]" />
                <h3 className="font-sans text-base font-semibold text-[#1A1A1A]">
                  Email Purchase Order ({emailPo.order_number})
                </h3>
              </div>
              <button onClick={() => setShowEmailModal(false)} className="text-[#716D66] hover:text-[#1A1A1A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {emailSuccessInfo ? (
              <div className="space-y-4 text-xs">
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 space-y-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>{emailSuccessInfo.message}</span>
                  </div>
                  <p className="text-[11px] text-emerald-700">
                    The order has been marked as emailed in your Purchase Orders ledger. You can also launch your local email client below if needed.
                  </p>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <a
                    href={emailSuccessInfo.mailtoUrl}
                    className="px-4 py-2 border border-[#E5E0D8] hover:border-[#B89B65] rounded font-medium inline-flex items-center gap-1.5 text-[#1A1A1A]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Mail App</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setShowEmailModal(false)}
                    className="px-4 py-2 bg-[#1A1A1A] text-white rounded font-medium cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSendPoEmail} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[#59554F] font-medium mb-1">Supplier Email *</label>
                  <input
                    type="email"
                    required
                    placeholder="supplier@example.com"
                    value={emailTo}
                    onChange={e => setEmailTo(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
                  />
                </div>

                <div>
                  <label className="block text-[#59554F] font-medium mb-1">Subject *</label>
                  <input
                    type="text"
                    required
                    value={emailSubject}
                    onChange={e => setEmailSubject(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#B89B65]"
                  />
                </div>

                <div>
                  <label className="block text-[#59554F] font-medium mb-1">Message Body *</label>
                  <textarea
                    rows={9}
                    required
                    value={emailBody}
                    onChange={e => setEmailBody(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded font-mono text-[11px] focus:outline-none focus:border-[#B89B65]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E0D8]">
                  <button
                    type="button"
                    onClick={() => setShowEmailModal(false)}
                    className="px-4 py-2 border border-[#E5E0D8] rounded hover:bg-[#F9F8F6] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSendingEmail}
                    className="px-4 py-2 bg-[#234233] hover:bg-[#1A3327] text-white rounded font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isSendingEmail ? 'Sending...' : 'Send Email'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
