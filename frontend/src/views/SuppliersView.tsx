import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { PageHeader } from '../components/common/PageHeader.tsx';
import { api } from '../api.ts';
import {
  Supplier,
  PurchaseOrder,
  Product,
  LowStockOrderSuggestion,
  CustomerRequestItem,
  SupplierPayableRow
} from '../types.ts';
import { SkeletonTableRows } from '../components/common/SkeletonLoader.tsx';
import {
  Plus,
  Search,
  Eye,
  Package,
  X,
  Trash2,
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  ClipboardList,
  Mail,
  Send,
  ExternalLink,
  CheckCircle2,
  CreditCard
} from 'lucide-react';

type SubTab = 'purchases' | 'what_to_order' | 'who_i_owe' | 'suppliers';
type PoStatusFilter = 'all' | 'draft' | 'ordered' | 'partial' | 'received' | 'cancelled';

interface PurchaseBuilderItem {
  key: string;
  variant_id: string;
  product_name: string;
  unit_label: string;
  quantity_ordered: string;
  batch_number: string;
  expiry_day: string;
  expiry_month: string;
  expiry_year: string;
  selling_price: string;
  buying_price: string;
}

const MONTHS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' }
];

function formatEtb(amount: number | string | null | undefined): string {
  const num = Number(amount || 0);
  return `${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;
}

function getLastDayOfMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function SuppliersView() {
  const { role } = useAuth();
  const { addToast } = useToast();
  const isAdmin = role === 'admin';

  const [activeTab, setActiveTab] = useState<SubTab>('purchases');
  const [isNewPurchaseMode, setIsNewPurchaseMode] = useState<boolean>(false);

  // Core data
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [lowStockSuggestions, setLowStockSuggestions] = useState<LowStockOrderSuggestion[]>([]);
  const [customerRequests, setCustomerRequests] = useState<CustomerRequestItem[]>([]);
  const [whoIOwe, setWhoIOwe] = useState<{
    you_owe_total: number;
    past_due_total: number;
    suppliers: SupplierPayableRow[];
  }>({ you_owe_total: 0, past_due_total: 0, suppliers: [] });

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Purchases list filters
  const [poStatusFilter, setPoStatusFilter] = useState<PoStatusFilter>('all');

  // Suppliers tab search
  const [supplierSearch, setSupplierSearch] = useState<string>('');

  // Customer request quick add
  const [newRequestName, setNewRequestName] = useState<string>('');
  const [isAddingRequest, setIsAddingRequest] = useState<boolean>(false);

  // Supplier Add/Edit Modal
  const [showSupplierModal, setShowSupplierModal] = useState<boolean>(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [supName, setSupName] = useState<string>('');
  const [supPhone, setSupPhone] = useState<string>('');
  const [supTin, setSupTin] = useState<string>('');
  const [supAccountNumber, setSupAccountNumber] = useState<string>('');
  const [supLeadTimeDays, setSupLeadTimeDays] = useState<string>('7');
  const [showMoreContact, setShowMoreContact] = useState<boolean>(true);
  const [supContactPerson, setSupContactPerson] = useState<string>('');
  const [supEmail, setSupEmail] = useState<string>('');
  const [supAddress, setSupAddress] = useState<string>('');
  const [isSavingSupplier, setIsSavingSupplier] = useState<boolean>(false);

  // New Purchase Form state (Admin Only)
  const [productSearchQuery, setProductSearchQuery] = useState<string>('');
  const [showQuickProductForm, setShowQuickProductForm] = useState<boolean>(false);
  const [quickProdName, setQuickProdName] = useState<string>('');
  const [quickProdSellingPrice, setQuickProdSellingPrice] = useState<string>('');
  const [quickProdMinStock, setQuickProdMinStock] = useState<string>('5');
  const [quickProdSku, setQuickProdSku] = useState<string>('');
  const [isCreatingQuickProduct, setIsCreatingQuickProduct] = useState<boolean>(false);

  const [builderItems, setBuilderItems] = useState<PurchaseBuilderItem[]>([]);
  const [poSupplierId, setPoSupplierId] = useState<string>('');
  const [poPaymentTerms, setPoPaymentTerms] = useState<'cash' | 'credit'>('credit');
  const [poPaidAmount, setPoPaidAmount] = useState<string>('');
  const [poDueDate, setPoDueDate] = useState<string>('');
  const [poIncludeVat, setPoIncludeVat] = useState<boolean>(false);
  const [poInvoiceNumber, setPoInvoiceNumber] = useState<string>('');
  const [poNotes, setPoNotes] = useState<string>('');
  const [sendEmailToSupplier, setSendEmailToSupplier] = useState<boolean>(false);
  const [recipientEmailOverride, setRecipientEmailOverride] = useState<string>('');
  const [isSavingPo, setIsSavingPo] = useState<boolean>(false);

  // View PO Detail / Payment / Email Modals
  const [viewingPo, setViewingPo] = useState<PurchaseOrder | null>(null);
  const [paymentAmountInput, setPaymentAmountInput] = useState<string>('');
  const [isRecordingPayment, setIsRecordingPayment] = useState<boolean>(false);

  const [emailPo, setEmailPo] = useState<PurchaseOrder | null>(null);
  const [emailTo, setEmailTo] = useState<string>('');
  const [emailSubject, setEmailSubject] = useState<string>('');
  const [emailBody, setEmailBody] = useState<string>('');
  const [isSendingEmail, setIsSendingEmail] = useState<boolean>(false);
  const [emailSuccessInfo, setEmailSuccessInfo] = useState<{ mailto_url: string; message: string } | null>(null);

  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [supData, poData, prodData, whatData, oweData] = await Promise.all([
        api.getSuppliers(),
        api.getPurchaseOrders(),
        api.getProducts(),
        api.getWhatToOrder(),
        api.getWhoIOwe()
      ]);
      setSuppliers(Array.isArray(supData) ? supData : []);
      setOrders(Array.isArray(poData) ? poData : []);
      setProducts(Array.isArray(prodData) ? prodData : []);
      setLowStockSuggestions(Array.isArray(whatData?.low_stock_products) ? whatData.low_stock_products : []);
      setCustomerRequests(Array.isArray(whatData?.customer_requests) ? whatData.customer_requests : []);
      setWhoIOwe(oweData || { you_owe_total: 0, past_due_total: 0, suppliers: [] });
    } catch (err: any) {
      console.error('[SuppliersView loadAllData]', err);
      setErrorMsg(err.message || 'Failed to load purchases and supplier data');
    } finally {
      setIsLoading(false);
    }
  };

  // Filtered POs
  const filteredOrders = useMemo(() => {
    if (poStatusFilter === 'all') return orders;
    return orders.filter(o => {
      const normalizedStatus = o.status === 'pending' ? 'ordered' : o.status;
      return normalizedStatus === poStatusFilter;
    });
  }, [orders, poStatusFilter]);

  // Filtered Suppliers
  const filteredSuppliers = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(s =>
      (s.company_name || '').toLowerCase().includes(q) ||
      (s.contact_person || '').toLowerCase().includes(q) ||
      (s.phone || '').toLowerCase().includes(q) ||
      (s.tin || '').toLowerCase().includes(q) ||
      (s.account_number || '').toLowerCase().includes(q)
    );
  }, [suppliers, supplierSearch]);

  // Product search matches for New Purchase form
  const matchingProducts = useMemo(() => {
    const q = productSearchQuery.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(p => {
        if (p.status === 'archived') return false;
        const nameMatch = (p.name || '').toLowerCase().includes(q);
        const variantMatch = (p.variants || []).some(
          v => (v.sku || '').toLowerCase().includes(q) || (v.barcode || '').toLowerCase().includes(q)
        );
        return nameMatch || variantMatch;
      })
      .slice(0, 8);
  }, [products, productSearchQuery]);

  // New Purchase totals
  const builderSubtotal = useMemo(() => {
    return builderItems.reduce((sum, item) => {
      const bp = Number(item.buying_price || 0);
      return sum + (isNaN(bp) ? 0 : bp);
    }, 0);
  }, [builderItems]);

  const builderVat = poIncludeVat ? Math.round(builderSubtotal * 0.15 * 100) / 100 : 0;
  const builderTotalToPay = Math.round((builderSubtotal + builderVat) * 100) / 100;

  // Supplier modal handlers
  const openAddSupplierModal = () => {
    setEditingSupplier(null);
    setSupName('');
    setSupPhone('');
    setSupTin('');
    setSupAccountNumber('');
    setSupLeadTimeDays('7');
    setSupContactPerson('');
    setSupEmail('');
    setSupAddress('');
    setShowMoreContact(true);
    setShowSupplierModal(true);
  };

  const openEditSupplierModal = (s: Supplier) => {
    setEditingSupplier(s);
    setSupName(s.company_name || '');
    setSupPhone(s.phone || '');
    setSupTin(s.tin || '');
    setSupAccountNumber(s.account_number || '');
    setSupLeadTimeDays(String(s.lead_time_days ?? 7));
    setSupContactPerson(s.contact_person || '');
    setSupEmail(s.email || '');
    setSupAddress(s.address || '');
    setShowMoreContact(true);
    setShowSupplierModal(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;

    setIsSavingSupplier(true);
    try {
      const payload = {
        company_name: supName.trim(),
        phone: supPhone.trim() || null,
        tin: supTin.trim() || null,
        account_number: supAccountNumber.trim() || null,
        lead_time_days: Math.max(0, parseInt(supLeadTimeDays || '7', 10) || 0),
        contact_person: supContactPerson.trim() || null,
        email: supEmail.trim() || null,
        address: supAddress.trim() || null
      };

      if (editingSupplier) {
        await api.updateSupplier(editingSupplier.id, payload);
      } else {
        await api.createSupplier(payload);
      }

      setShowSupplierModal(false);
      await loadAllData();
    } catch (err: any) {
      alert(err.message || 'Failed to save supplier');
    } finally {
      setIsSavingSupplier(false);
    }
  };

  const handleToggleSupplierActive = async (s: Supplier) => {
    const isCurrentlyActive = Number(s.is_active ?? 1) === 1;
    const actionWord = isCurrentlyActive ? 'deactivate' : 'reactivate';
    if (!confirm(`Are you sure you want to ${actionWord} "${s.company_name}"?`)) return;

    try {
      await api.toggleSupplierActive(s.id);
      await loadAllData();
    } catch (err: any) {
      alert(err.message || `Failed to ${actionWord} supplier`);
    }
  };

  // New Purchase Form handlers (Admin only)
  const openNewPurchaseForm = () => {
    if (!isAdmin) return;
    setBuilderItems([]);
    setPoSupplierId('');
    setPoPaymentTerms('credit');
    setPoPaidAmount('');
    setPoDueDate('');
    setPoIncludeVat(false);
    setPoInvoiceNumber('');
    setPoNotes('');
    setSendEmailToSupplier(false);
    setRecipientEmailOverride('');
    setProductSearchQuery('');
    setShowQuickProductForm(false);
    setIsNewPurchaseMode(true);
  };

  const addProductToBuilder = (prod: Product, specificVariantId?: string) => {
    const variant = (prod.variants || []).find(v => v.id === specificVariantId) || prod.variants?.[0];
    if (!variant) {
      alert(`Product "${prod.name}" has no variants to order.`);
      return;
    }

    const existingIdx = builderItems.findIndex(item => item.variant_id === variant.id);
    if (existingIdx >= 0) {
      const next = [...builderItems];
      const currentQty = Number(next[existingIdx].quantity_ordered || 1);
      next[existingIdx] = {
        ...next[existingIdx],
        quantity_ordered: String(currentQty + 1)
      };
      setBuilderItems(next);
    } else {
      setBuilderItems(prev => [
        ...prev,
        {
          key: `${variant.id}-${Date.now()}`,
          variant_id: variant.id,
          product_name: prod.name,
          unit_label: prod.category_name || variant.size || 'Unit',
          quantity_ordered: '',
          batch_number: '',
          expiry_day: 'last',
          expiry_month: '',
          expiry_year: '',
          selling_price: String(variant.selling_price ?? prod.selling_price ?? ''),
          buying_price: ''
        }
      ]);
    }
    setProductSearchQuery('');
    setShowQuickProductForm(false);
  };

  const handleOpenQuickProduct = () => {
    if (!isAdmin) return;
    setQuickProdName(productSearchQuery.trim());
    setQuickProdSellingPrice('');
    setQuickProdMinStock('5');
    setQuickProdSku('');
    setShowQuickProductForm(true);
  };

  const handleCreateQuickProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !quickProdName.trim()) return;

    setIsCreatingQuickProduct(true);
    try {
      const res = await api.quickCreateProduct({
        name: quickProdName.trim(),
        selling_price: Number(quickProdSellingPrice || 0),
        min_stock_level: Number(quickProdMinStock || 5),
        sku: quickProdSku.trim() || undefined
      });

      setProducts(prev => [res.product, ...prev]);
      addProductToBuilder(res.product, res.variant?.id);
      setShowQuickProductForm(false);
    } catch (err: any) {
      alert(err.message || 'Failed to create product');
    } finally {
      setIsCreatingQuickProduct(false);
    }
  };

  const updateBuilderItem = (key: string, field: keyof PurchaseBuilderItem, value: string) => {
    setBuilderItems(prev => prev.map(item => (item.key === key ? { ...item, [field]: value } : item)));
  };

  const removeBuilderItem = (key: string) => {
    setBuilderItems(prev => prev.filter(item => item.key !== key));
  };

  const resolveExpiryDate = (item: PurchaseBuilderItem): string | null => {
    if (!item.expiry_month || !item.expiry_year) return null;
    const yearNum = Number(item.expiry_year);
    const monthNum = Number(item.expiry_month);
    const dayNum = item.expiry_day === 'last' || !item.expiry_day
      ? getLastDayOfMonth(yearNum, monthNum)
      : Math.min(Number(item.expiry_day), getLastDayOfMonth(yearNum, monthNum));
    return `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!poSupplierId) {
      alert('Please choose a supplier.');
      return;
    }
    if (builderItems.length === 0) {
      alert('Please add at least one product to the purchase.');
      return;
    }

    for (const item of builderItems) {
      if (!item.quantity_ordered || Number(item.quantity_ordered) <= 0) {
        alert(`Please enter a valid quantity for "${item.product_name}".`);
        return;
      }
      if (!item.batch_number.trim()) {
        alert(`Please enter a Batch # for "${item.product_name}".`);
        return;
      }
      if (item.buying_price === '' || Number(item.buying_price) < 0) {
        alert(`Please enter a valid buying price for "${item.product_name}".`);
        return;
      }
    }

    setIsSavingPo(true);
    try {
      const res = await api.createPurchaseOrder({
        supplier_id: poSupplierId,
        status: 'ordered',
        payment_terms: poPaymentTerms,
        paid_amount: poPaymentTerms === 'credit' ? Number(poPaidAmount || 0) : builderTotalToPay,
        due_date: poPaymentTerms === 'credit' && poDueDate ? poDueDate : null,
        include_vat: poIncludeVat,
        supplier_invoice_number: poInvoiceNumber.trim() || null,
        notes: poNotes.trim() || null,
        send_email: sendEmailToSupplier,
        recipient_email: sendEmailToSupplier ? recipientEmailOverride.trim() || null : null,
        items: builderItems.map(item => ({
          is_custom: false,
          variant_id: item.variant_id,
          quantity_ordered: Number(item.quantity_ordered),
          batch_number: item.batch_number.trim(),
          expiry_date: resolveExpiryDate(item),
          selling_price: Number(item.selling_price || 0),
          buying_price: Number(item.buying_price || 0)
        }))
      });

      if (res?.email_status?.attempted) {
        if (res.email_status.sent) {
          addToast({
            type: 'success',
            title: `Purchase ${res.orderNumber} Saved & Emailed`,
            message: `Purchase order logged for delivery to ${res.email_status.recipient}.`
          });
        } else {
          addToast({
            type: 'warning',
            title: `Purchase ${res.orderNumber} Saved`,
            message: res.email_status.error || 'Email could not be sent automatically; you can retry from the PO details.'
          });
        }
      } else {
        addToast({
          type: 'success',
          title: `Purchase ${res.orderNumber} Saved`,
          message: 'Purchase order recorded successfully.'
        });
      }

      setIsNewPurchaseMode(false);
      setActiveTab('purchases');
      await loadAllData();
    } catch (err: any) {
      alert(err.message || 'Failed to save purchase');
    } finally {
      setIsSavingPo(false);
    }
  };

  // PO Actions
  const handleReceivePo = async (po: PurchaseOrder) => {
    if (!confirm(`Confirm delivery and receive stock for ${po.order_number}? Inventory levels and batches will be updated.`)) {
      return;
    }
    try {
      await api.receivePurchaseOrder(po.id);
      if (viewingPo?.id === po.id) setViewingPo(null);
      await loadAllData();
    } catch (err: any) {
      alert(err.message || 'Failed to receive purchase order');
    }
  };

  const handleCancelPo = async (po: PurchaseOrder) => {
    if (!isAdmin) return;
    if (!confirm(`Cancel Purchase Order ${po.order_number}?`)) return;
    try {
      await api.cancelPurchaseOrder(po.id);
      if (viewingPo?.id === po.id) setViewingPo(null);
      await loadAllData();
    } catch (err: any) {
      alert(err.message || 'Failed to cancel purchase order');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingPo || !isAdmin) return;
    const amt = Number(paymentAmountInput || 0);
    if (amt <= 0) return;

    setIsRecordingPayment(true);
    try {
      await api.recordPoPayment(viewingPo.id, { amount: amt });
      setPaymentAmountInput('');
      setViewingPo(null);
      await loadAllData();
    } catch (err: any) {
      alert(err.message || 'Failed to record payment');
    } finally {
      setIsRecordingPayment(false);
    }
  };

  // Email modal helpers
  const openEmailModal = (po: PurchaseOrder) => {
    const supplier = suppliers.find(s => s.id === po.supplier_id);
    const items = po.items || [];
    const lines = items.map((it, idx) => {
      const name = it.is_custom ? it.item_name || 'Custom Item' : it.product_name || 'Catalog Item';
      const batch = it.batch_number ? ` | Batch: ${it.batch_number}` : '';
      const exp = it.expiry_date ? ` | Exp: ${String(it.expiry_date).slice(0, 10)}` : '';
      return `${idx + 1}. ${name} — Qty: ${it.quantity_ordered} @ ${Number(it.unit_cost).toFixed(2)} ETB (Line: ${Number(it.total_cost).toFixed(2)} ETB)${batch}${exp}`;
    });
    const acctLine = supplier?.account_number ? `Our Account #: ${supplier.account_number}\n` : '';
    const termsLine = po.payment_terms === 'credit'
      ? `Payment Terms: Credit${po.due_date ? ` (Due: ${String(po.due_date).slice(0, 10)})` : ''}\n`
      : 'Payment Terms: Cash\n';
    const vatLine = po.include_vat ? `VAT (15%): ${formatEtb(po.vat_amount || 0)}\n` : '';
    const notesLine = po.notes ? `\nNotes: ${po.notes}\n` : '';

    setEmailPo(po);
    setEmailTo(po.supplier_email || supplier?.email || po.email_recipient || '');
    setEmailSubject(`Purchase Order ${po.order_number} — Hirbit Collection`);
    setEmailBody(
      `Dear ${po.supplier_name || 'Supplier'},\n\n` +
      `Please find our Purchase Order ${po.order_number} from Hirbit Collection:\n` +
      acctLine +
      termsLine +
      `\nItems:\n${lines.join('\n')}\n\n` +
      `Subtotal: ${formatEtb(po.subtotal ?? po.total_cost)}\n` +
      vatLine +
      `Total: ${formatEtb(po.total_cost)}\n` +
      notesLine +
      `\nBest regards,\nHirbit Collection`
    );
    setEmailSuccessInfo(null);
  };

  const handleSendPoEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailPo || !emailTo.trim()) return;
    setIsSendingEmail(true);
    try {
      const res = await api.sendPurchaseOrderEmail(emailPo.id, {
        to_email: emailTo.trim(),
        subject: emailSubject.trim(),
        message: emailBody.trim()
      });
      setEmailSuccessInfo({ mailto_url: res.mailto_url, message: res.message });
      await loadAllData();
    } catch (err: any) {
      alert(err.message || 'Failed to log PO email');
    } finally {
      setIsSendingEmail(false);
    }
  };

  // Customer request actions
  const handleAddCustomerRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRequestName.trim()) return;
    setIsAddingRequest(true);
    try {
      await api.createCustomerRequest({ item_name: newRequestName.trim() });
      setNewRequestName('');
      await loadAllData();
    } catch (err: any) {
      alert(err.message || 'Failed to log customer request');
    } finally {
      setIsAddingRequest(false);
    }
  };

  const handleStockRequest = async (id: string) => {
    try {
      await api.stockCustomerRequest(id);
      await loadAllData();
    } catch (err: any) {
      alert(err.message || 'Failed to mark request as stocked');
    }
  };

  const handleDismissRequest = async (id: string) => {
    try {
      await api.dismissCustomerRequest(id);
      await loadAllData();
    } catch (err: any) {
      alert(err.message || 'Failed to dismiss request');
    }
  };

  const getStatusBadge = (status: string) => {
    const s = status === 'pending' ? 'ordered' : status;
    if (s === 'received') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (s === 'partial') return 'bg-amber-50 text-amber-700 border-amber-200';
    if (s === 'ordered') return 'bg-[#EAF3EE] text-[#1C4E3D] border-[#CBE2D6]';
    if (s === 'draft') return 'bg-gray-100 text-gray-600 border-gray-200';
    return 'bg-red-50 text-red-700 border-red-200';
  };

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 11 }, (_, i) => String(currentYear + i));

  // =========================================================================
  // VIEW: NEW PURCHASE FORM (< Back to purchases — Admin Only)
  // =========================================================================
  if (isNewPurchaseMode) {
    if (!isAdmin) {
      return (
        <div className="p-6 max-w-lg mx-auto mt-10 bg-white border border-red-200 rounded-xl text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-red-600 mx-auto" />
          <h2 className="text-lg font-semibold text-[#1A1A1A]">Admin Access Required</h2>
          <p className="text-xs text-[#716D66]">
            Only Admin users can create new purchase orders or quick-add products.
          </p>
          <button
            type="button"
            onClick={() => setIsNewPurchaseMode(false)}
            className="px-4 py-2 bg-[#1C4E3D] text-white rounded-lg text-xs font-medium cursor-pointer"
          >
            Back to purchases
          </button>
        </div>
      );
    }

    return (
      <div className="p-4 sm:p-6 space-y-5 font-sans">
        <button
          type="button"
          onClick={() => setIsNewPurchaseMode(false)}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#59554F] hover:text-[#1A1A1A] cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Back to purchases</span>
        </button>

        <form onSubmit={handleSavePurchase} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: Search + Line-Item Builder */}
          <div className="lg:col-span-8 space-y-4">
            <div className="relative">
              <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">
                Search by any part of the name or code
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#8C8275] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search products, or scan the carton..."
                  value={productSearchQuery}
                  onChange={e => setProductSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 bg-white border border-[#E5E0D8] rounded-lg text-xs focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>

              {/* Search Dropdown + Inline Admin Quick-Add */}
              {productSearchQuery.trim() && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-[#E5E0D8] rounded-lg shadow-lg z-30 max-h-72 overflow-y-auto divide-y divide-[#F0EDE8]">
                  {matchingProducts.map(prod => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => addProductToBuilder(prod)}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-[#F9F8F6] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div>
                        <p className="text-xs font-medium text-[#1A1A1A]">{prod.name}</p>
                        <p className="text-[11px] text-[#716D66] font-mono">
                          {prod.variants?.[0]?.sku || 'No SKU'} · Selling: {formatEtb(prod.selling_price)}
                        </p>
                      </div>
                      <span className="text-[11px] font-medium text-[#1C4E3D]">+ Add</span>
                    </button>
                  ))}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={handleOpenQuickProduct}
                      className="w-full px-3.5 py-2.5 text-left bg-[#FAF9F7] hover:bg-[#EAF3EE] text-[#1C4E3D] text-xs font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add "{productSearchQuery.trim()}" as a new product</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Inline Quick-Add New Product Form (Admin Only) */}
            {showQuickProductForm && isAdmin && (
              <div className="bg-white border border-[#CBE2D6] rounded-xl p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between border-b border-[#F0EDE8] pb-2">
                  <span className="text-xs font-semibold text-[#1C4E3D]">
                    Quick-Add New Product to Catalog
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowQuickProductForm(false)}
                    className="text-gray-400 hover:text-gray-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-medium text-[#1A1A1A] mb-1">Product name *</label>
                    <input
                      type="text"
                      value={quickProdName}
                      onChange={e => setQuickProdName(e.target.value)}
                      className="w-full p-2 border border-[#E5E0D8] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#1A1A1A] mb-1">Selling price (ETB) *</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={quickProdSellingPrice}
                      onChange={e => setQuickProdSellingPrice(e.target.value)}
                      className="w-full p-2 border border-[#E5E0D8] rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#1A1A1A] mb-1">Low stock limit</label>
                    <input
                      type="number"
                      min="0"
                      value={quickProdMinStock}
                      onChange={e => setQuickProdMinStock(e.target.value)}
                      className="w-full p-2 border border-[#E5E0D8] rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#1A1A1A] mb-1">SKU (optional)</label>
                    <input
                      type="text"
                      value={quickProdSku}
                      onChange={e => setQuickProdSku(e.target.value)}
                      placeholder="Auto-generated if blank"
                      className="w-full p-2 border border-[#E5E0D8] rounded-md font-mono"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowQuickProductForm(false)}
                    className="px-3 py-1.5 border border-[#E5E0D8] rounded-md text-xs text-[#59554F] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateQuickProduct}
                    disabled={isCreatingQuickProduct || !quickProdName.trim()}
                    className="px-4 py-1.5 bg-[#1C4E3D] text-white rounded-md text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    {isCreatingQuickProduct ? 'Creating...' : 'Create & Add to Order'}
                  </button>
                </div>
              </div>
            )}

            {/* Empty State or Line-Item Cards */}
            {builderItems.length === 0 ? (
              <div className="bg-white border border-[#E5E0D8] rounded-xl p-12 text-center space-y-1.5">
                <p className="text-sm font-semibold text-[#1A1A1A]">Nothing added yet</p>
                <p className="text-xs text-[#716D66]">
                  Search above and work down the supplier's paper.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {builderItems.map(item => (
                  <div key={item.key} className="bg-white border border-[#E5E0D8] rounded-xl p-4 sm:p-5 space-y-4 shadow-xs">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#1A1A1A]">{item.product_name}</h3>
                      <button
                        type="button"
                        onClick={() => removeBuilderItem(item.key)}
                        className="p-1.5 text-red-500 hover:bg-red-50 rounded-md cursor-pointer"
                        title="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div>
                        <label className="block font-semibold text-[#1A1A1A] mb-1">
                          Quantity <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={item.quantity_ordered}
                          onChange={e => updateBuilderItem(item.key, 'quantity_ordered', e.target.value)}
                          className="w-full p-2.5 border border-[#E5E0D8] rounded-lg font-mono focus:outline-none focus:border-[#1C4E3D]"
                        />
                        <span className="text-[11px] text-[#716D66] mt-1 block">{item.unit_label}</span>
                      </div>

                      <div>
                        <label className="block font-semibold text-[#1A1A1A] mb-1">
                          Batch # <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={item.batch_number}
                          onChange={e => updateBuilderItem(item.key, 'batch_number', e.target.value)}
                          className="w-full p-2.5 border border-[#E5E0D8] rounded-lg font-mono focus:outline-none focus:border-[#1C4E3D]"
                        />
                      </div>
                    </div>

                    {/* Expiry * */}
                    <div className="text-xs">
                      <label className="block font-semibold text-[#1A1A1A] mb-1">
                        Expiry <span className="text-red-600">*</span>
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <select
                          value={item.expiry_day}
                          onChange={e => updateBuilderItem(item.key, 'expiry_day', e.target.value)}
                          className="p-2.5 border border-[#E5E0D8] rounded-lg bg-white text-xs focus:outline-none focus:border-[#1C4E3D]"
                        >
                          <option value="last">Last day</option>
                          {Array.from({ length: 31 }, (_, i) => String(i + 1)).map(d => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                        <select
                          value={item.expiry_month}
                          onChange={e => updateBuilderItem(item.key, 'expiry_month', e.target.value)}
                          className="p-2.5 border border-[#E5E0D8] rounded-lg bg-white text-xs focus:outline-none focus:border-[#1C4E3D]"
                        >
                          <option value="">Month</option>
                          {MONTHS.map(m => (
                            <option key={m.value} value={m.value}>{m.label}</option>
                          ))}
                        </select>
                        <select
                          value={item.expiry_year}
                          onChange={e => updateBuilderItem(item.key, 'expiry_year', e.target.value)}
                          className="p-2.5 border border-[#E5E0D8] rounded-lg bg-white text-xs focus:outline-none focus:border-[#1C4E3D]"
                        >
                          <option value="">Year</option>
                          {years.map(y => (
                            <option key={y} value={y}>{y}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div>
                        <label className="block font-semibold text-[#1A1A1A] mb-1">
                          Selling price <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          value={item.selling_price}
                          onChange={e => updateBuilderItem(item.key, 'selling_price', e.target.value)}
                          className="w-full p-2.5 border border-[#E5E0D8] rounded-lg font-mono focus:outline-none focus:border-[#1C4E3D]"
                        />
                        <span className="text-[11px] text-[#716D66] mt-1 block">What one sells for.</span>
                      </div>

                      <div>
                        <label className="block font-semibold text-[#1A1A1A] mb-1">
                          Buying price <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          value={item.buying_price}
                          onChange={e => updateBuilderItem(item.key, 'buying_price', e.target.value)}
                          className="w-full p-2.5 border border-[#E5E0D8] rounded-lg font-mono focus:outline-none focus:border-[#1C4E3D]"
                        />
                        <span className="text-[11px] text-[#716D66] mt-1 block">
                          What the supplier charges for this quantity.
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Your order Sidebar */}
          <div className="lg:col-span-4 bg-white border border-[#E5E0D8] rounded-xl p-5 space-y-4 shadow-xs text-xs">
            <div>
              <h2 className="text-base font-semibold text-[#1A1A1A]">Your order</h2>
              <p className="text-xs text-[#716D66] font-mono mt-0.5">Items: {builderItems.length}</p>
            </div>

            <div>
              <label className="block font-semibold text-[#1A1A1A] mb-1">
                Supplier <span className="text-red-600">*</span>
              </label>
              <select
                required
                value={poSupplierId}
                onChange={e => {
                  const nextId = e.target.value;
                  setPoSupplierId(nextId);
                  const found = suppliers.find(s => s.id === nextId);
                  setRecipientEmailOverride(found?.email || '');
                }}
                className="w-full p-2.5 border border-[#E5E0D8] rounded-lg bg-white text-xs focus:outline-none focus:border-[#1C4E3D]"
              >
                <option value="">Choose a supplier</option>
                {suppliers
                  .filter(s => Number(s.is_active ?? 1) === 1)
                  .map(s => (
                    <option key={s.id} value={s.id}>{s.company_name}</option>
                  ))}
              </select>
            </div>

            {/* Payment Terms Toggle: Cash / Credit */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPoPaymentTerms('cash')}
                className={`py-2 px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  poPaymentTerms === 'cash'
                    ? 'border-[#1C4E3D] bg-[#EAF3EE] text-[#1C4E3D]'
                    : 'border-[#E5E0D8] bg-white text-[#59554F]'
                }`}
              >
                Cash
              </button>
              <button
                type="button"
                onClick={() => setPoPaymentTerms('credit')}
                className={`py-2 px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  poPaymentTerms === 'credit'
                    ? 'border-[#1C4E3D] bg-[#EAF3EE] text-[#1C4E3D]'
                    : 'border-[#E5E0D8] bg-white text-[#59554F]'
                }`}
              >
                Credit
              </button>
            </div>

            {/* Credit-specific fields */}
            {poPaymentTerms === 'credit' && (
              <div className="space-y-3">
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">Paid this amount</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={poPaidAmount}
                    onChange={e => setPoPaidAmount(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded-lg font-mono focus:outline-none focus:border-[#1C4E3D]"
                  />
                  <span className="text-[11px] text-[#716D66] mt-1 block">
                    Leave blank if nothing has been paid yet.
                  </span>
                </div>

                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">Payment due</label>
                  <input
                    type="date"
                    value={poDueDate}
                    onChange={e => setPoDueDate(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded-lg font-mono focus:outline-none focus:border-[#1C4E3D]"
                  />
                </div>
              </div>
            )}

            {/* Include VAT (15%) */}
            <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={poIncludeVat}
                onChange={e => setPoIncludeVat(e.target.checked)}
                className="w-4 h-4 rounded border-[#E5E0D8] text-[#1C4E3D] focus:ring-0"
              />
              <span className="text-xs font-medium text-[#1A1A1A]">Include VAT (15%)</span>
            </label>

            {/* Line-item breakdown */}
            <div className="border-t border-[#F0EDE8] pt-3 space-y-2">
              {builderItems.length === 0 ? (
                <p className="text-xs text-[#716D66] text-center py-2">Nothing added yet</p>
              ) : (
                builderItems.map(item => (
                  <div key={item.key} className="flex items-center justify-between text-xs">
                    <span className="text-[#1A1A1A] truncate pr-2">{item.product_name}</span>
                    <span className="font-mono tabular-nums text-[#59554F] shrink-0">
                      {formatEtb(item.buying_price || 0)}
                    </span>
                  </div>
                ))
              )}

              <div className="border-t border-[#F0EDE8] pt-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#59554F]">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatEtb(builderSubtotal)}</span>
                </div>
                {poIncludeVat && (
                  <div className="flex items-center justify-between text-xs text-[#59554F]">
                    <span>VAT (15%)</span>
                    <span className="font-mono tabular-nums">{formatEtb(builderVat)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between text-sm font-semibold text-[#1A1A1A] pt-1">
                  <span>Total to pay</span>
                  <span className="font-mono tabular-nums">{formatEtb(builderTotalToPay)}</span>
                </div>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#1A1A1A] mb-1">Supplier invoice # (optional)</label>
              <input
                type="text"
                value={poInvoiceNumber}
                onChange={e => setPoInvoiceNumber(e.target.value)}
                className="w-full p-2.5 border border-[#E5E0D8] rounded-lg font-mono focus:outline-none focus:border-[#1C4E3D]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#1A1A1A] mb-1">Add a note</label>
              <textarea
                rows={3}
                value={poNotes}
                onChange={e => setPoNotes(e.target.value)}
                className="w-full p-2.5 border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#1C4E3D]"
              />
            </div>

            {/* Email purchase order to supplier */}
            <div className="p-3 bg-[#FAF9F7] border border-[#E5E0D8] rounded-lg space-y-2.5">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={sendEmailToSupplier}
                  onChange={e => setSendEmailToSupplier(e.target.checked)}
                  className="w-4 h-4 rounded border-[#D8D2C7] text-[#1C4E3D] focus:ring-0 cursor-pointer"
                />
                <span className="text-xs font-semibold text-[#1A1A1A]">
                  Email purchase order to supplier
                </span>
              </label>

              {sendEmailToSupplier && (
                <div className="space-y-2 pt-1">
                  <div>
                    <label className="block text-[11px] font-medium text-[#59554F] mb-1">
                      Recipient email
                    </label>
                    <input
                      type="email"
                      placeholder="supplier@example.com"
                      value={recipientEmailOverride}
                      onChange={e => setRecipientEmailOverride(e.target.value)}
                      className="w-full p-2 bg-white border border-[#E5E0D8] rounded-md text-xs focus:outline-none focus:border-[#1C4E3D]"
                    />
                  </div>
                  {!recipientEmailOverride.trim() && (
                    <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1.5">
                      This supplier does not have an email saved yet. Enter a recipient email above to send the PO.
                    </p>
                  )}
                  <p className="text-[10px] text-[#716D66]">
                    Includes PO #, Your A/C #, itemized products, batch/expiry, unit &amp; line prices, VAT, payment terms, and notes.
                  </p>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={isSavingPo}
              className="w-full py-2.5 bg-[#1C4E3D] hover:bg-[#143B2E] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSavingPo ? 'Saving purchase...' : 'Save purchase'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // =========================================================================
  // MAIN PURCHASES MODULE VIEW (4 Sub-Tabs)
  // =========================================================================
  return (
    <div className="p-4 sm:p-6 space-y-5 font-sans">
      <PageHeader
        title="Purchases"
        subtitle="Record what arrives, track what you owe suppliers."
        tabs={[
          { id: 'purchases', label: 'Purchases' },
          { id: 'what_to_order', label: 'What to order' },
          { id: 'who_i_owe', label: 'Who I owe' },
          { id: 'suppliers', label: 'Suppliers' }
        ]}
        activeTab={activeTab}
        onTabChange={id => setActiveTab(id as SubTab)}
        actions={
          activeTab === 'purchases' && isAdmin ? (
            <button
              type="button"
              onClick={openNewPurchaseForm}
              className="w-full sm:w-auto justify-center px-4 py-2 bg-[#1C4E3D] hover:bg-[#143B2E] text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New purchase</span>
            </button>
          ) : undefined
        }
      />

      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button type="button" onClick={loadAllData} className="underline font-semibold cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* TAB 1: PURCHASES */}
      {activeTab === 'purchases' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'draft', label: 'Draft' },
                { id: 'ordered', label: 'Ordered' },
                { id: 'partial', label: 'Partial' },
                { id: 'received', label: 'Received' },
                { id: 'cancelled', label: 'Cancelled' }
              ] as Array<{ id: PoStatusFilter; label: string }>
            ).map(pill => {
              const count = pill.id === 'all'
                ? orders.length
                : orders.filter(o => (o.status === 'pending' ? 'ordered' : o.status) === pill.id).length;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setPoStatusFilter(pill.id)}
                  className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    poStatusFilter === pill.id
                      ? 'bg-[#1C4E3D] text-white border-[#1C4E3D]'
                      : 'bg-white text-[#59554F] border-[#E5E0D8] hover:border-[#1C4E3D]'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span className="font-mono text-[10px] opacity-80">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="bg-white border border-[#E5E0D8] rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs divide-y divide-[#E5E0D8]">
                <thead className="bg-[#FAF9F7] text-[#716D66] uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">PO #</th>
                    <th className="py-3 px-4">SUPPLIER</th>
                    <th className="py-3 px-4">DATE</th>
                    <th className="py-3 px-4 text-right">ITEMS</th>
                    <th className="py-3 px-4 text-right">TOTAL (ETB)</th>
                    <th className="py-3 px-4">STATUS</th>
                    <th className="py-3 px-4 text-right">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE8]">
                  {isLoading ? (
                    <SkeletonTableRows cols={7} rows={6} />
                  ) : filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[#716D66]">
                        No purchase orders match this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map(po => {
                      const normStatus = po.status === 'pending' ? 'ordered' : po.status;
                      const isActionable = normStatus === 'draft' || normStatus === 'ordered' || normStatus === 'partial';
                      return (
                        <tr key={po.id} className="hover:bg-[#FAF9F7] transition-colors">
                          <td className="py-3 px-4 font-mono font-medium text-[#1A1A1A] whitespace-nowrap">
                            {po.order_number}
                          </td>
                          <td className="py-3 px-4 text-[#1A1A1A] font-medium">
                            {po.supplier_name}
                          </td>
                          <td className="py-3 px-4 font-mono text-[#59554F] whitespace-nowrap">
                            {po.created_at ? new Date(po.created_at).toLocaleDateString() : '—'}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-right text-[#1A1A1A]">
                            {po.item_count ?? po.items?.length ?? 0}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-right font-semibold text-[#1A1A1A] whitespace-nowrap">
                            {formatEtb(po.total_cost)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="inline-flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-medium border capitalize ${getStatusBadge(normStatus)}`}
                              >
                                {normStatus}
                              </span>
                              {po.payment_terms === 'credit' && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                                  Credit
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setViewingPo(po)}
                                className="p-1.5 text-[#59554F] hover:text-[#1A1A1A] hover:bg-[#EFECE6] rounded cursor-pointer"
                                title="View purchase details"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              {isActionable && (
                                <button
                                  type="button"
                                  onClick={() => handleReceivePo(po)}
                                  className="p-1.5 text-[#1C4E3D] hover:bg-[#EAF3EE] rounded cursor-pointer"
                                  title="Receive stock"
                                >
                                  <Package className="w-4 h-4" />
                                </button>
                              )}
                              {isActionable && isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleCancelPo(po)}
                                  className="p-1.5 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                                  title="Cancel purchase order"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              )}
                            </div>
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
      )}

      {/* TAB 2: WHAT TO ORDER */}
      {activeTab === 'what_to_order' && (
        <div className="space-y-6">
          <div className="space-y-2.5">
            <p className="text-xs text-[#716D66]">
              From the last 60 days of sales, covering the next 30 days plus the wait for delivery. Quantities are in the packs you buy in.
            </p>
            <div className="bg-white border border-[#E5E0D8] rounded-xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs divide-y divide-[#E5E0D8]">
                  <thead className="bg-[#FAF9F7] text-[#716D66] uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-3 px-4">PRODUCT</th>
                      <th className="py-3 px-4 text-right">ON HAND</th>
                      <th className="py-3 px-4 text-right">SELLS / DAY</th>
                      <th className="py-3 px-4 text-right">COVER LEFT</th>
                      <th className="py-3 px-4 text-right">ORDER</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EDE8]">
                    {isLoading ? (
                      <SkeletonTableRows cols={5} rows={4} />
                    ) : lowStockSuggestions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-[#716D66]">
                          All active products have sufficient stock cover for the next 30 days plus delivery lead time.
                        </td>
                      </tr>
                    ) : (
                      lowStockSuggestions.map(item => {
                        const sellsPerDay = Number(item.sells_per_day ?? 0);
                        const coverLeft = item.cover_left_days;
                        const packSize = Math.max(1, Number(item.pack_size || 1));
                        const packUnit = item.pack_unit || 'units';
                        const orderUnits = Number(item.order_needed_units ?? item.suggested_order ?? 0);
                        const orderPacks = Number(item.order_packs ?? (orderUnits > 0 ? Math.ceil(orderUnits / packSize) : 0));
                        const statusLabel =
                          item.status === 'out_of_stock' || item.on_hand <= 0
                            ? 'Out of stock'
                            : item.status === 'critical'
                            ? 'Critical — below lead time'
                            : 'Getting low';
                        const statusColor =
                          item.on_hand <= 0 || item.status === 'critical'
                            ? 'text-rose-700 bg-rose-50 border-rose-200'
                            : 'text-amber-800 bg-amber-50 border-amber-200';

                        return (
                          <tr key={item.product_id} className="hover:bg-[#FAF9F7]">
                            <td className="py-3 px-4">
                              <p className="font-semibold text-[#1A1A1A]">{item.product_name}</p>
                              <div className="flex flex-wrap items-center gap-2 mt-1">
                                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${statusColor}`}>
                                  {statusLabel}
                                </span>
                                <span className="text-[11px] text-[#716D66]">
                                  {item.supplier_name
                                    ? `${item.supplier_name} · ${item.lead_time_days ?? 7}d delivery`
                                    : `Default ${item.lead_time_days ?? 7}d delivery`}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#1A1A1A] whitespace-nowrap">
                              <span>{item.on_hand}</span>
                              <span className="text-[11px] text-[#716D66] block">units</span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[#59554F] whitespace-nowrap">
                              <span>{sellsPerDay.toFixed(2)}</span>
                              <span className="text-[10px] text-[#8C8275] block">
                                {item.sold_60d ?? 0} sold / 60d
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                              {coverLeft !== null && coverLeft !== undefined ? (
                                <>
                                  <span className={coverLeft <= (item.lead_time_days ?? 7) ? 'text-rose-700 font-semibold' : 'text-[#1A1A1A] font-medium'}>
                                    {Number(coverLeft).toFixed(1)}d
                                  </span>
                                  <span className="text-[10px] text-[#8C8275] block">
                                    Target {item.target_cover_days ?? 37}d
                                  </span>
                                </>
                              ) : (
                                <span className="text-[11px] font-sans text-[#8C8275]">No recent sales</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                              {orderUnits > 0 ? (
                                <>
                                  <span className="font-semibold text-[#1C4E3D] block">
                                    {orderPacks} {packUnit}
                                  </span>
                                  <span className="text-[11px] text-[#716D66] block">
                                    {orderUnits} units{packSize > 1 ? ` (${packSize}/pack)` : ''}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span className="font-semibold text-[#59554F] block">0 {packUnit}</span>
                                  <span className="text-[10px] text-[#8C8275] block">
                                    Min limit: {item.low_stock_limit} units
                                  </span>
                                </>
                              )}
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

          <div className="border-t border-[#E5E0D8] pt-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-[#59554F]" />
                <h2 className="text-sm font-semibold text-[#1A1A1A]">Customers asked for</h2>
              </div>

              <form onSubmit={handleAddCustomerRequest} className="flex items-center gap-2 w-full sm:w-auto">
                <input
                  type="text"
                  placeholder="Log requested item..."
                  value={newRequestName}
                  onChange={e => setNewRequestName(e.target.value)}
                  className="flex-1 sm:w-56 px-3 py-1.5 bg-white border border-[#E5E0D8] rounded-lg text-xs focus:outline-none focus:border-[#1C4E3D]"
                />
                <button
                  type="submit"
                  disabled={isAddingRequest || !newRequestName.trim()}
                  className="px-3 py-1.5 bg-[#1C4E3D] text-white rounded-lg text-xs font-medium cursor-pointer disabled:opacity-50 shrink-0"
                >
                  + Log
                </button>
              </form>
            </div>

            <div className="bg-white border border-[#E5E0D8] rounded-xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs divide-y divide-[#E5E0D8]">
                  <thead className="bg-[#FAF9F7] text-[#716D66] uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-3 px-4">ASKED FOR</th>
                      <th className="py-3 px-4 text-right">TIMES</th>
                      <th className="py-3 px-4 text-right">ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EDE8]">
                    {customerRequests.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-10 text-center text-[#716D66]">
                          No pending customer walk-away requests.
                        </td>
                      </tr>
                    ) : (
                      customerRequests.map(req => (
                        <tr key={req.id} className="hover:bg-[#FAF9F7]">
                          <td className="py-3 px-4">
                            <p className="font-medium text-[#1A1A1A]">{req.item_name}</p>
                            <span className="text-[11px] text-[#716D66]">
                              {req.notes || 'Customer walk-away demand'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#1A1A1A]">
                            {req.request_count}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleStockRequest(req.id)}
                                className="px-2.5 py-1 bg-white border border-[#E5E0D8] hover:border-[#1C4E3D] text-[#1A1A1A] rounded-md text-xs font-medium cursor-pointer"
                              >
                                Stocked it
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDismissRequest(req.id)}
                                className="px-2 py-1 text-xs font-medium text-[#59554F] hover:text-red-600 cursor-pointer"
                              >
                                Dismiss
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: WHO I OWE */}
      {activeTab === 'who_i_owe' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white border border-[#E5E0D8] rounded-xl p-5 shadow-xs">
              <span className="text-[11px] uppercase tracking-wider font-semibold text-[#716D66]">
                YOU OWE IN TOTAL
              </span>
              <p className="text-2xl sm:text-3xl font-mono font-bold text-[#1A1A1A] mt-2 tabular-nums">
                {formatEtb(whoIOwe.you_owe_total)}
              </p>
            </div>

            <div className="bg-white border border-red-200 rounded-xl p-5 shadow-xs">
              <span className="text-[11px] uppercase tracking-wider font-semibold text-[#716D66]">
                PAST ITS DUE DATE
              </span>
              <p className="text-2xl sm:text-3xl font-mono font-bold text-red-700 mt-2 tabular-nums">
                {formatEtb(whoIOwe.past_due_total)}
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#E5E0D8] rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs divide-y divide-[#E5E0D8]">
                <thead className="bg-[#FAF9F7] text-[#716D66] uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">SUPPLIER</th>
                    <th className="py-3 px-4 text-right">PURCHASES</th>
                    <th className="py-3 px-4 text-right">BILLED</th>
                    <th className="py-3 px-4 text-right">PAID</th>
                    <th className="py-3 px-4 text-right">STILL OWED</th>
                    <th className="py-3 px-4 text-right">DUE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE8]">
                  {isLoading ? (
                    <SkeletonTableRows cols={6} rows={4} />
                  ) : whoIOwe.suppliers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-[#716D66]">
                        You have no unpaid credit balances with suppliers.
                      </td>
                    </tr>
                  ) : (
                    whoIOwe.suppliers.map(row => (
                      <tr key={row.supplier_id} className="hover:bg-[#FAF9F7]">
                        <td className="py-3.5 px-4 font-medium text-[#1A1A1A]">{row.supplier_name}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#59554F]">
                          {row.purchases_count}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#1A1A1A]">
                          {formatEtb(row.billed)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#59554F]">
                          {formatEtb(row.paid)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#1A1A1A]">
                          {formatEtb(row.still_owed)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          {row.overdue_amount > 0 ? (
                            <span className="inline-flex items-center gap-1 text-red-600 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>{formatEtb(row.overdue_amount)} overdue</span>
                            </span>
                          ) : row.earliest_due_date ? (
                            <span className="text-[#59554F]">
                              Due {new Date(row.earliest_due_date).toLocaleDateString()}
                            </span>
                          ) : (
                            <span className="text-emerald-700">On track</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SUPPLIERS */}
      {activeTab === 'suppliers' && (
        <div className="space-y-4">
          {/* Top Supplier Performance Summary Table */}
          <div className="bg-white border border-[#E5E0D8] rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs divide-y divide-[#E5E0D8]">
                <thead className="bg-[#FAF9F7] text-[#716D66] uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">SUPPLIER</th>
                    <th className="py-3 px-4 text-right">ORDERS</th>
                    <th className="py-3 px-4 text-right">SPENT</th>
                    <th className="py-3 px-4 text-right">DELIVERED IN FULL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE8]">
                  {suppliers.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-[#716D66]">
                        No supplier purchase metrics yet.
                      </td>
                    </tr>
                  ) : (
                    suppliers.map(s => (
                      <tr key={`perf-${s.id}`} className="hover:bg-[#FAF9F7]">
                        <td className="py-3 px-4 font-medium text-[#1A1A1A]">{s.company_name}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#59554F]">
                          {s.orders_count ?? 0}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1A1A1A]">
                          {formatEtb(s.total_spent ?? 0)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-700">
                          {Number(s.delivered_in_full_percent ?? 100).toFixed(1)}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Search & + Add Supplier */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#8C8275] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search suppliers..."
                value={supplierSearch}
                onChange={e => setSupplierSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-white border border-[#E5E0D8] rounded-lg text-xs focus:outline-none focus:border-[#1C4E3D]"
              />
            </div>

            <button
              type="button"
              onClick={openAddSupplierModal}
              className="w-full sm:w-auto justify-center px-4 py-2 bg-[#1C4E3D] hover:bg-[#143B2E] text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Supplier</span>
            </button>
          </div>

          {/* Suppliers Directory Table */}
          <div className="bg-white border border-[#E5E0D8] rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs divide-y divide-[#E5E0D8]">
                <thead className="bg-[#FAF9F7] text-[#716D66] uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">NAME</th>
                    <th className="py-3 px-4">CONTACT PERSON</th>
                    <th className="py-3 px-4">PHONE</th>
                    <th className="py-3 px-4">TIN / ACCOUNT</th>
                    <th className="py-3 px-4">STATUS</th>
                    <th className="py-3 px-4 text-right">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE8]">
                  {filteredSuppliers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-[#716D66]">
                        No suppliers found.
                      </td>
                    </tr>
                  ) : (
                    filteredSuppliers.map(s => {
                      const active = Number(s.is_active ?? 1) === 1;
                      return (
                        <tr key={s.id} className="hover:bg-[#FAF9F7]">
                          <td className="py-3.5 px-4 font-medium text-[#1A1A1A]">{s.company_name}</td>
                          <td className="py-3.5 px-4 text-[#59554F]">{s.contact_person || '—'}</td>
                          <td className="py-3.5 px-4 font-mono text-[#59554F]">{s.phone || '—'}</td>
                          <td className="py-3.5 px-4 font-mono text-[11px] text-[#59554F]">
                            <div>TIN {s.tin || '—'}</div>
                            <div className="text-[#8C8275]">A/C {s.account_number || '—'}</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className={`text-xs font-medium ${active ? 'text-emerald-700' : 'text-gray-400'}`}>
                              {active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => openEditSupplierModal(s)}
                                className="text-xs font-medium text-[#1A1A1A] hover:underline cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleSupplierActive(s)}
                                className={`text-xs font-medium hover:underline cursor-pointer ${
                                  active ? 'text-red-600' : 'text-emerald-700'
                                }`}
                              >
                                {active ? 'Deactivate' : 'Reactivate'}
                              </button>
                            </div>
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
      )}

      {/* MODAL: ADD / EDIT SUPPLIER */}
      {showSupplierModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E5E0D8] w-full max-w-md p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-[#1A1A1A]">
                  {editingSupplier ? 'Edit Supplier' : 'Add Supplier'}
                </h3>
                <p className="text-xs text-[#716D66] mt-0.5">
                  {editingSupplier
                    ? 'Update supplier details and account information.'
                    : 'Add a new supplier to your network.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSupplierModal(false)}
                className="text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSupplier} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-[#1A1A1A] mb-1">
                  Supplier name <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Supplier name"
                  value={supName}
                  onChange={e => setSupName(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">Phone</label>
                  <input
                    type="text"
                    placeholder="Phone number"
                    value={supPhone}
                    onChange={e => setSupPhone(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded-lg font-mono focus:outline-none focus:border-[#1C4E3D]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">Lead Time (days)</label>
                  <input
                    type="number"
                    min="0"
                    max="365"
                    step="1"
                    placeholder="7"
                    value={supLeadTimeDays}
                    onChange={e => setSupLeadTimeDays(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded-lg font-mono tabular-nums focus:outline-none focus:border-[#1C4E3D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">Supplier TIN</label>
                  <input
                    type="text"
                    placeholder="Supplier TIN"
                    value={supTin}
                    onChange={e => setSupTin(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded-lg font-mono focus:outline-none focus:border-[#1C4E3D]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">Your A/C number</label>
                  <input
                    type="text"
                    placeholder="e.g. P-013"
                    value={supAccountNumber}
                    onChange={e => setSupAccountNumber(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded-lg font-mono focus:outline-none focus:border-[#1C4E3D]"
                  />
                  <span className="text-[10px] text-[#716D66] mt-1 block">
                    Your customer account with this supplier.
                  </span>
                </div>
              </div>

              {/* Expandable More contact details */}
              <div className="border border-[#E5E0D8] rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowMoreContact(!showMoreContact)}
                  className="w-full px-3.5 py-2.5 bg-[#FAF9F7] flex items-center justify-between text-left cursor-pointer"
                >
                  <div>
                    <span className="font-semibold text-[#1A1A1A] block">More contact details</span>
                    <span className="text-[11px] text-[#716D66]">
                      Contact person, email, and address.
                    </span>
                  </div>
                  {showMoreContact ? (
                    <ChevronUp className="w-4 h-4 text-[#716D66]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#716D66]" />
                  )}
                </button>

                {showMoreContact && (
                  <div className="p-3.5 space-y-3 bg-white border-t border-[#E5E0D8]">
                    <div>
                      <label className="block font-semibold text-[#1A1A1A] mb-1">Contact Person</label>
                      <input
                        type="text"
                        placeholder="Contact person name"
                        value={supContactPerson}
                        onChange={e => setSupContactPerson(e.target.value)}
                        className="w-full p-2.5 border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#1C4E3D]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#1A1A1A] mb-1">Email</label>
                      <input
                        type="email"
                        placeholder="Email address"
                        value={supEmail}
                        onChange={e => setSupEmail(e.target.value)}
                        className="w-full p-2.5 border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#1C4E3D]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#1A1A1A] mb-1">Address</label>
                      <textarea
                        rows={2}
                        placeholder="Address"
                        value={supAddress}
                        onChange={e => setSupAddress(e.target.value)}
                        className="w-full p-2.5 border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#1C4E3D]"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSupplierModal(false)}
                  className="px-4 py-2 border border-[#E5E0D8] rounded-lg text-xs font-medium text-[#59554F] hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingSupplier || !supName.trim()}
                  className="px-4 py-2 bg-[#1C4E3D] hover:bg-[#143B2E] text-white rounded-lg text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {isSavingSupplier ? 'Saving...' : editingSupplier ? 'Save Changes' : 'Add Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: VIEW PURCHASE ORDER DETAILS */}
      {viewingPo && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E5E0D8] w-full max-w-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
              <div>
                <h3 className="text-lg font-semibold text-[#1A1A1A] font-mono">{viewingPo.order_number}</h3>
                <p className="text-xs text-[#716D66]">
                  {viewingPo.supplier_name} · Created by {viewingPo.created_by_name || 'Admin'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingPo(null)}
                className="text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#FAF9F7] p-3 rounded-lg border border-[#E5E0D8]">
              <div>
                <span className="text-[10px] uppercase text-[#716D66] block">Terms</span>
                <span className="font-semibold capitalize">{viewingPo.payment_terms || 'cash'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-[#716D66] block">Total</span>
                <span className="font-mono font-semibold">{formatEtb(viewingPo.total_cost)}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-[#716D66] block">Paid</span>
                <span className="font-mono font-semibold">{formatEtb(viewingPo.paid_amount || 0)}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-[#716D66] block">Balance</span>
                <span className="font-mono font-semibold text-red-700">
                  {formatEtb(Math.max(0, Number(viewingPo.total_cost) - Number(viewingPo.paid_amount || 0)))}
                </span>
              </div>
            </div>

            <div className="border border-[#E5E0D8] rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs divide-y divide-[#E5E0D8]">
                <thead className="bg-[#FAF9F7] text-[#716D66] text-[10px] uppercase">
                  <tr>
                    <th className="py-2 px-3">Item</th>
                    <th className="py-2 px-3">Batch #</th>
                    <th className="py-2 px-3">Expiry</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE8]">
                  {(viewingPo.items || []).map(it => (
                    <tr key={it.id}>
                      <td className="py-2 px-3 font-medium">
                        {it.is_custom ? it.item_name : it.product_name || 'Catalog Item'}
                      </td>
                      <td className="py-2 px-3 font-mono text-[#59554F]">{it.batch_number || '—'}</td>
                      <td className="py-2 px-3 font-mono text-[#59554F]">
                        {it.expiry_date ? new Date(it.expiry_date).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">{it.quantity_ordered}</td>
                      <td className="py-2 px-3 text-right font-mono font-semibold">{formatEtb(it.total_cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Record Credit Payment (Admin Only) */}
            {isAdmin &&
              viewingPo.payment_terms === 'credit' &&
              viewingPo.status !== 'cancelled' &&
              Number(viewingPo.total_cost) - Number(viewingPo.paid_amount || 0) > 0 && (
                <form onSubmit={handleRecordPayment} className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    max={Math.max(0, Number(viewingPo.total_cost) - Number(viewingPo.paid_amount || 0))}
                    placeholder="Record payment amount (ETB)"
                    value={paymentAmountInput}
                    onChange={e => setPaymentAmountInput(e.target.value)}
                    className="flex-1 p-2 border border-[#E5E0D8] rounded-lg font-mono"
                  />
                  <button
                    type="submit"
                    disabled={isRecordingPayment || !paymentAmountInput}
                    className="px-4 py-2 bg-[#1C4E3D] text-white rounded-lg font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>{isRecordingPayment ? 'Recording...' : 'Record Payment'}</span>
                  </button>
                </form>
              )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E5E0D8]">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingPo;
                    setViewingPo(null);
                    openEmailModal(target);
                  }}
                  className="px-3.5 py-2 border border-[#E5E0D8] rounded-lg font-medium text-[#1A1A1A] hover:bg-gray-50 flex items-center gap-1.5 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Send Email</span>
                </button>
              )}
              {(viewingPo.status === 'ordered' || viewingPo.status === 'pending' || viewingPo.status === 'draft' || viewingPo.status === 'partial') && (
                <button
                  type="button"
                  onClick={() => handleReceivePo(viewingPo)}
                  className="px-4 py-2 bg-[#1C4E3D] text-white rounded-lg font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>Receive Stock</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SEND PO EMAIL */}
      {emailPo && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E5E0D8] w-full max-w-lg p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
              <div>
                <h3 className="text-base font-semibold text-[#1A1A1A]">Send Purchase Order Email</h3>
                <p className="text-[11px] text-[#716D66] font-mono">{emailPo.order_number}</p>
              </div>
              <button type="button" onClick={() => setEmailPo(null)} className="text-gray-400 hover:text-gray-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {emailSuccessInfo ? (
              <div className="space-y-4">
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{emailSuccessInfo.message}</span>
                </div>
                <div className="flex justify-end gap-2">
                  <a
                    href={emailSuccessInfo.mailto_url}
                    className="px-4 py-2 bg-[#1C4E3D] text-white rounded-lg font-medium inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Mail App</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setEmailPo(null)}
                    className="px-4 py-2 border border-[#E5E0D8] rounded-lg cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSendPoEmail} className="space-y-3">
                <div>
                  <label className="block font-medium mb-1">Recipient Email *</label>
                  <input
                    type="email"
                    required
                    value={emailTo}
                    onChange={e => setEmailTo(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Subject *</label>
                  <input
                    type="text"
                    required
                    value={emailSubject}
                    onChange={e => setEmailSubject(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Message *</label>
                  <textarea
                    rows={6}
                    required
                    value={emailBody}
                    onChange={e => setEmailBody(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded-lg font-mono text-[11px]"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEmailPo(null)}
                    className="px-4 py-2 border border-[#E5E0D8] rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSendingEmail}
                    className="px-4 py-2 bg-[#1C4E3D] text-white rounded-lg font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isSendingEmail ? 'Sending...' : 'Log & Send Email'}</span>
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
