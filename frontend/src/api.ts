import {
  User,
  Product,
  Category,
  Subcategory,
  Brand,
  InventoryItem,
  InventoryMovement,
  Customer,
  Sale,
  Supplier,
  PurchaseOrder,
  Expense,
  BusinessSettings,
  Notification,
  AuditLog,
  ParentInventoryProduct,
  InventoryStats,
  SlowMovingInventoryItem,
  CashSession,
  SalesReportResponse,
  PnlReportResponse,
  StockValueReportResponse,
  ChannelsReportResponse,
  OwedToUsReportResponse,
  WastageReportResponse
} from './types.ts';

const TOKEN_KEY = 'aurum_jwt_token';

// Base URL resolution: Reads VITE_API_BASE_URL (standard) or VITE_API_URL, falling back to relative ''
const rawBaseUrl =
  (typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL)
    : '') || '';

export const API_BASE_URL = String(rawBaseUrl).replace(/\/$/, '');

export class ApiError extends Error {
  public status: number;
  public details?: any;

  constructor(message: string, status: number, details?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string, persist = true) {
  if (typeof window === 'undefined') return;
  if (persist) {
    localStorage.setItem(TOKEN_KEY, token);
    sessionStorage.removeItem(TOKEN_KEY);
  } else {
    sessionStorage.setItem(TOKEN_KEY, token);
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function clearStoredToken() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
}

/**
 * Dispatch a client-side notification toast event
 */
export function emitToast(type: 'success' | 'error' | 'warning' | 'info', message: string, title?: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('hirbit:toast', {
        detail: { type, message, title, timestamp: Date.now() }
      })
    );
    window.dispatchEvent(
      new CustomEvent('aurum:toast', {
        detail: { type, message, title, timestamp: Date.now() }
      })
    );
  }
}

/**
 * Robust query string builder that filters out undefined, null, empty strings, and 'undefined'/'null' literal strings
 */
function buildQueryString(params?: Record<string, any>): string {
  if (!params) return '';
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '' && value !== 'undefined' && value !== 'null') {
      searchParams.append(key, String(value));
    }
  }
  const str = searchParams.toString();
  return str ? `?${str}` : '';
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  // Normalize full URL
  const url = endpoint.startsWith('http://') || endpoint.startsWith('https://')
    ? endpoint
    : `${API_BASE_URL}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  // Request Interceptor: Attach headers and Bearer token
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);
  try {
    response = await fetch(url, {
      ...options,
      headers,
      signal: options.signal ?? controller.signal
    });
  } catch (networkErr: any) {
    const isTimeout = networkErr?.name === 'AbortError';
    const errorMsg = isTimeout
      ? 'Request timed out. Please check your connection and try again.'
      : `Unable to connect to Hirbit Collection API server at ${url}. Please check your connection.`;
    emitToast('error', errorMsg, isTimeout ? 'Connection Timeout' : 'Network Disconnected');
    throw new ApiError(errorMsg, 0);
  } finally {
    clearTimeout(timeoutId);
  }

  const data = await response.json().catch(() => null);

  // Response Interceptors
  if (!response.ok) {
    let errorMessage = data?.error || data?.message || `HTTP error ${response.status}`;

    // Format Zod field validation errors if present
    if (data?.details && Array.isArray(data.details)) {
      const fieldErrors = data.details.map((d: any) => `${d.path ? d.path.join('.') + ': ' : ''}${d.message}`).join('; ');
      if (fieldErrors) {
        errorMessage = `${errorMessage} (${fieldErrors})`;
      }
    }

    // 401 Unauthorized Interceptor: Expired or invalid token
    if (response.status === 401) {
      clearStoredToken();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('aurum:auth_expired'));
        window.dispatchEvent(new CustomEvent('hirbit:auth_expired'));
        emitToast('warning', 'Your session has expired. Please sign in again.', 'Session Expired');
      }
    }

    // 403 Forbidden Interceptor: Insufficient RBAC role privileges
    if (response.status === 403) {
      emitToast('error', errorMessage || 'Access denied: your assigned role cannot perform this action.', 'Restricted Policy');
    }

    // 500 Server Error Interceptor
    if (response.status >= 500) {
      emitToast('error', errorMessage || 'An unexpected backend server error occurred.', 'Server Fault');
    }

    throw new ApiError(errorMessage, response.status, data?.details);
  }

  return data as T;
}

export const api = {
  // Auth
  login: (credential: string, password: string, rememberMe = true) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ credential, password, rememberMe })
    }),
  logout: () =>
    request<{ message: string }>('/api/auth/logout', { method: 'POST' }),

  quickSwitch: (targetRole: 'admin' | 'store_person' | 'sales') =>
    request<{ token: string; user: User }>('/api/auth/quick-switch', {
      method: 'POST',
      body: JSON.stringify({ targetRole })
    }),

  getMe: () => request<{ user: User }>('/api/auth/me'),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ message: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword })
    }),

  // Products
  getProducts: (params?: { category?: string; subcategory?: string; search?: string; brand?: string; status?: string }) => {
    return request<Product[]>(`/api/products${buildQueryString(params)}`);
  },

  autocompleteProducts: (query: string) => {
    return request<Product[]>(`/api/products/autocomplete?q=${encodeURIComponent(query)}`);
  },

  lookupBarcode: (barcode: string) =>
    request<any>(`/api/products/barcode/${encodeURIComponent(barcode)}`),

  createProduct: (data: any) =>
    request<{ id: string; message: string }>('/api/products', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  updateProduct: (id: string, data: any) =>
    request<{ message: string }>(`/api/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  archiveProduct: (id: string) =>
    request<{ message: string }>(`/api/products/${id}`, {
      method: 'DELETE'
    }),

  approveProduct: (id: string) =>
    request<{ message: string }>(`/api/products/${id}/approve`, {
      method: 'POST'
    }),

  rejectProduct: (id: string, reason?: string) =>
    request<{ message: string }>(`/api/products/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    }),

  getPendingProductCount: () =>
    request<{ count: number }>('/api/products/approval/pending-count'),

  getCategories: () => request<Category[]>('/api/products/categories/all'),
  createCategory: (data: { name: string; description?: string }) =>
    request<Category>('/api/products/categories', { method: 'POST', body: JSON.stringify(data) }),
  updateCategory: (id: string, data: { name?: string; description?: string; is_active?: number }) =>
    request<{ message: string }>(`/api/products/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  getSubcategories: (params?: { category_id?: string }) => {
    return request<Subcategory[]>(`/api/products/subcategories/all${buildQueryString(params)}`);
  },
  createSubcategory: (data: { category_id: string; name: string; description?: string }) =>
    request<Subcategory>('/api/products/subcategories', { method: 'POST', body: JSON.stringify(data) }),
  updateSubcategory: (id: string, data: { name?: string; description?: string; is_active?: number }) =>
    request<{ message: string }>(`/api/products/subcategories/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteSubcategory: (id: string) =>
    request<{ message: string }>(`/api/products/subcategories/${id}`, { method: 'DELETE' }),

  getBrands: () => request<Brand[]>('/api/products/brands/all'),
  createBrand: (data: { name: string; country?: string }) =>
    request<Brand>('/api/products/brands', { method: 'POST', body: JSON.stringify(data) }),

  // Inventory
  getInventory: (params?: { lowStockOnly?: boolean; search?: string; categoryId?: string; status?: string; grouped?: boolean }) => {
    return request<ParentInventoryProduct[]>(`/api/inventory${buildQueryString(params)}`);
  },

  getInventoryStats: () => request<InventoryStats>('/api/inventory/stats'),

  getSlowMovingInventory: () => request<SlowMovingInventoryItem[]>('/api/inventory/slow-moving'),

  adjustInventory: (data: { variant_id: string; new_quantity?: number; quantity?: number; adjustment_type?: string; type?: string; reason: string; reference_id?: string }) =>
    request<any>('/api/inventory/adjust', { method: 'POST', body: JSON.stringify(data) }),

  updateInventoryVariant: (variantId: string, data: { sku?: string; barcode?: string; size?: string; color?: string; selling_price?: number; purchase_price?: number; min_threshold?: number }) =>
    request<any>(`/api/inventory/variant/${variantId}`, { method: 'PATCH', body: JSON.stringify(data) }),

  receiveInventory: (data: { po_number?: string; notes?: string; items: { variant_id: string; quantity_received: number }[] }) =>
    request<any>('/api/inventory/receive', { method: 'POST', body: JSON.stringify(data) }),

  getInventoryMovements: (params?: { variant_id?: string; type?: string; limit?: number }) => {
    return request<InventoryMovement[]>(`/api/inventory/movements${buildQueryString(params)}`);
  },

  // POS
  getPosSessionStatus: () =>
    request<{ has_open_session: boolean; session: { id: string; opened_at: string; opened_by_name: string; status: string } | null }>('/api/pos/session-status'),
  checkout: (data: {
    cart_items: { variant_id: string; quantity: number }[];
    customer_id?: string;
    payment_method: string;
    payment_channel_id?: string | null;
    payment_reference?: string | null;
    discount_amount?: number;
    discount_type?: 'fixed' | 'percentage';
    include_vat?: boolean;
    notes?: string;
    idempotency_key?: string;
  }) => request<{ message: string; receipt: any }>('/api/pos/checkout', {
    method: 'POST',
    body: JSON.stringify(data)
  }),

  // Sales
  getSales: (params?: { period?: string; startDate?: string; endDate?: string; cashierId?: string; paymentMethod?: string; status?: string; search?: string; limit?: number }) => {
    return request<Sale[]>(`/api/sales${buildQueryString(params)}`);
  },

  getSalesLedger: (params?: { period?: string; startDate?: string; endDate?: string; cashierId?: string; paymentMethod?: string; status?: string; search?: string; limit?: number }) => {
    return request<{ sales: Sale[]; kpis: SalesLedgerKpis }>(
      `/api/sales${buildQueryString({ ...params, includeSummary: '1' })}`
    );
  },

  getSaleDetails: (id: string) =>
    request<{ sale: Sale; items: any[]; payments: any[]; refunds: any[] }>(`/api/sales/${id}`),

  refundSale: (id: string, data: { items?: any[]; reason: string; refund_amount?: number; restock?: boolean }) =>
    request<any>(`/api/sales/${id}/refund`, { method: 'POST', body: JSON.stringify(data) }),

  // Customers
  getCustomers: (params?: { search?: string }) => {
    return request<Customer[]>(`/api/customers${buildQueryString(params)}`);
  },

  getCustomerDetails: (id: string) =>
    request<{ customer: Customer; purchases: any[] }>(`/api/customers/${id}`),

  createCustomer: (data: Partial<Customer>) =>
    request<Customer>('/api/customers', { method: 'POST', body: JSON.stringify(data) }),

  updateCustomer: (id: string, data: Partial<Customer>) =>
    request<Customer>(`/api/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  // Suppliers & POs
  getSuppliers: () => request<Supplier[]>('/api/suppliers'),
  createSupplier: (data: Partial<Supplier>) =>
    request<Supplier>('/api/suppliers', { method: 'POST', body: JSON.stringify(data) }),
  updateSupplier: (id: string, data: Partial<Supplier>) =>
    request<Supplier>(`/api/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  toggleSupplierActive: (id: string) =>
    request<Supplier>(`/api/suppliers/${id}/toggle-active`, { method: 'PATCH' }),

  getWhatToOrder: () =>
    request<{ low_stock_products: LowStockOrderSuggestion[]; customer_requests: CustomerRequestItem[] }>('/api/suppliers/what-to-order'),
  getWhoIOwe: () =>
    request<{ you_owe_total: number; past_due_total: number; suppliers: any[] }>('/api/suppliers/who-i-owe'),
  createCustomerRequest: (data: { item_name: string; notes?: string }) =>
    request<any>('/api/suppliers/customer-requests', { method: 'POST', body: JSON.stringify(data) }),
  stockCustomerRequest: (id: string) =>
    request<any>(`/api/suppliers/customer-requests/${id}/stock`, { method: 'POST' }),
  dismissCustomerRequest: (id: string) =>
    request<any>(`/api/suppliers/customer-requests/${id}/dismiss`, { method: 'POST' }),
  quickCreateProduct: (data: { name: string; category_id?: string | null; selling_price: number; purchase_price?: number; min_stock_level?: number; sku?: string }) =>
    request<{ product: Product; variant: any }>('/api/suppliers/quick-product', { method: 'POST', body: JSON.stringify(data) }),

  getPurchaseOrders: () => request<PurchaseOrder[]>('/api/suppliers/purchase-orders/all'),
  createPurchaseOrder: (data: any) =>
    request<any>('/api/suppliers/purchase-orders', { method: 'POST', body: JSON.stringify(data) }),
  receivePurchaseOrder: (id: string, data?: { items?: Array<{ id: string; quantity_received: number }> }) =>
    request<any>(`/api/suppliers/purchase-orders/${id}/receive`, {
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined
    }),
  cancelPurchaseOrder: (id: string) =>
    request<any>(`/api/suppliers/purchase-orders/${id}/cancel`, { method: 'POST' }),
  recordPoPayment: (id: string, data: { amount: number; notes?: string }) =>
    request<any>(`/api/suppliers/purchase-orders/${id}/payment`, { method: 'POST', body: JSON.stringify(data) }),
  sendPurchaseOrderEmail: (id: string, data: { to_email: string; subject: string; message: string }) =>
    request<{ success: boolean; order_number: string; email_sent_at: string; email_recipient: string; mailto_url: string; message: string }>(
      `/api/suppliers/purchase-orders/${id}/send-email`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  // Store Assets
  getAssets: (params?: { category?: string; status?: string; search?: string }) =>
    request<{ assets: any[]; summary: { total_count: number; total_purchase_value: number; total_current_value: number; active_count: number; maintenance_count: number } }>(
      `/api/assets${buildQueryString(params)}`
    ),
  createAsset: (data: any) =>
    request<any>('/api/assets', { method: 'POST', body: JSON.stringify(data) }),
  updateAsset: (id: string, data: any) =>
    request<any>(`/api/assets/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteAsset: (id: string) =>
    request<any>(`/api/assets/${id}`, { method: 'DELETE' }),

  // Expenses
  getExpenses: (params?: { categoryId?: string; startDate?: string; endDate?: string }) => {
    return request<Expense[]>(`/api/expenses${buildQueryString(params)}`);
  },
  getExpenseCategories: () => request<any[]>('/api/expense-categories'),
  createExpenseCategory: (data: { name: string; description?: string }) =>
    request<any>('/api/expense-categories', { method: 'POST', body: JSON.stringify(data) }),
  createExpense: (data: {
    category_id: string;
    amount: number;
    expense_date?: string;
    date?: string;
    note?: string;
    title?: string;
    description?: string;
    payment_method?: string;
  }) => request<any>('/api/expenses', { method: 'POST', body: JSON.stringify(data) }),
  deleteExpense: (id: string) =>
    request<any>(`/api/expenses/${id}`, { method: 'DELETE' }),

  // Reports
  getDashboardReports: (period = '30d', startDate?: string, endDate?: string) => {
    return request<any>(`/api/reports/dashboard${buildQueryString({ period, startDate, endDate })}`);
  },

  // Users (Admin only)
  getUsers: () => request<User[]>('/api/users'),
  createUser: (data: any) => request<User>('/api/users', { method: 'POST', body: JSON.stringify(data) }),
  updateUser: (id: string, data: any) => request<User>(`/api/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  resetUserPassword: (id: string, new_password: string) =>
    request<{ success: boolean; message: string }>(`/api/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ new_password })
    }),
  deleteUser: (id: string) =>
    request<{ archived: boolean; deleted: boolean; message: string }>(`/api/users/${id}`, {
      method: 'DELETE'
    }),
  toggleUserActive: (id: string) => request<any>(`/api/users/${id}/toggle-active`, { method: 'PATCH' }),

  // Settings, Payment Channels & Data Backup / Restore
  getSettings: () => request<BusinessSettings>('/api/settings'),
  updateSettings: (data: Partial<BusinessSettings>) =>
    request<BusinessSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(data) }),
  getPaymentChannels: (activeOnly = false) =>
    request<any[]>(`/api/settings/payment-channels${activeOnly ? '?active=true' : ''}`),
  createPaymentChannel: (data: {
    code?: string;
    name: string;
    short_name?: string | null;
    kind: string;
    provider?: string | null;
    account_number?: string | null;
    account_or_merchant_number?: string | null;
    ask_reference?: boolean;
  }) =>
    request<any>('/api/settings/payment-channels', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  toggleRetirePaymentChannel: (id: string) =>
    request<any>(`/api/settings/payment-channels/${id}/retire`, { method: 'PATCH' }),
  exportBackup: (params: { range: 'daily' | 'weekly' | 'monthly' | 'custom' | 'all'; start_date?: string; end_date?: string }) =>
    request<any>(`/api/settings/backup${buildQueryString(params)}`),
  restoreBackup: (payload: { version?: string; exported_at?: string; data: Record<string, any[]> }) =>
    request<{ success: boolean; message: string; restored_tables: number; total_rows_restored: number; table_counts: Record<string, number> }>('/api/settings/restore', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  // Shifts
  getCurrentShift: () => request<{ shift: any | null }>('/api/shifts/current'),
  startShift: (data: { starting_cash: number; notes?: string }) =>
    request<any>('/api/shifts/start', { method: 'POST', body: JSON.stringify(data) }),
  closeShift: (data: { ending_cash: number; notes?: string }) =>
    request<any>('/api/shifts/close', { method: 'POST', body: JSON.stringify(data) }),

  // Cash Sessions
  getCashSessions: () =>
    request<{ active_session: CashSession | null; history: CashSession[] }>('/api/cash-sessions'),
  getActiveCashSession: () =>
    request<{ session: CashSession | null }>('/api/cash-sessions/active'),
  openCashSession: (data: { opening_float: number; notes?: string }) =>
    request<{ session: CashSession }>('/api/cash-sessions/open', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  closeCashSession: (id: string, data: { closing_cash: number; notes?: string }) =>
    request<{ session: CashSession }>(`/api/cash-sessions/${id}/close`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // Reports Module V2
  getSalesReport: (params?: { period?: string; groupBy?: string; startDate?: string; endDate?: string }) => {
    return request<SalesReportResponse>(`/api/reports/sales${buildQueryString(params)}`);
  },
  getPnlReport: (params?: { period?: string; startDate?: string; endDate?: string }) => {
    return request<PnlReportResponse>(`/api/reports/pnl${buildQueryString(params)}`);
  },
  getStockValueReport: () =>
    request<StockValueReportResponse>('/api/reports/stock-value'),
  getChannelsReport: (params?: { period?: string; startDate?: string; endDate?: string }) => {
    return request<ChannelsReportResponse>(`/api/reports/channels${buildQueryString(params)}`);
  },
  getOwedToUsReport: () =>
    request<OwedToUsReportResponse>('/api/reports/owed-to-us'),
  settleCustomerCredit: (data: { customer_id: string; amount: number; payment_method?: string; notes?: string }) =>
    request<{ success: boolean; customer: any }>('/api/reports/settle-credit', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  getWastageReport: (params?: { atRiskDays?: number; period?: string; startDate?: string; endDate?: string }) => {
    return request<WastageReportResponse>(`/api/reports/wastage${buildQueryString(params)}`);
  },

  // Audit & Notifications
  getAuditLogs: (params?: { action?: string; action_type?: string; entityType?: string; from?: string; to?: string; search?: string; limit?: number }) => {
    return request<AuditLog[]>(`/api/audit/logs${buildQueryString(params)}`);
  },
  getNotifications: () => request<Notification[]>('/api/audit/notifications'),
  markNotificationRead: (id: string) => request<any>(`/api/audit/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () => request<any>('/api/audit/notifications/read-all', { method: 'POST' })
};
