export type Role = 'admin' | 'store_person' | 'sales';

export type AppView =
  | 'dashboard'
  | 'pos'
  | 'products'
  | 'inventory'
  | 'suppliers'
  | 'assets'
  | 'sales'
  | 'cash_management'
  | 'customers'
  | 'expenses'
  | 'reports'
  | 'employees'
  | 'settings'
  | 'audit'
  | 'profile';

export const ROLE_ALLOWED_VIEWS: Record<Role, readonly AppView[]> = {
  admin: [
    'dashboard',
    'pos',
    'products',
    'inventory',
    'suppliers',
    'assets',
    'sales',
    'cash_management',
    'customers',
    'expenses',
    'reports',
    'employees',
    'settings',
    'audit',
    'profile'
  ],
  store_person: [
    'dashboard',
    'pos',
    'products',
    'inventory',
    'suppliers',
    'assets',
    'sales',
    'cash_management',
    'customers',
    'expenses',
    'reports',
    'profile'
  ],
  sales: [
    'pos',
    'sales',
    'cash_management',
    'customers',
    'profile'
  ]
};

export const ROLE_DEFAULT_VIEW: Record<Role, AppView> = {
  admin: 'dashboard',
  store_person: 'dashboard',
  sales: 'pos'
};

export function isViewAllowedForRole(role: Role | null | undefined, view: string | null | undefined): boolean {
  if (!role || !view || typeof view !== 'string') return false;
  if (!Object.prototype.hasOwnProperty.call(ROLE_ALLOWED_VIEWS, role)) return false;
  const allowed = ROLE_ALLOWED_VIEWS[role];
  if (!Array.isArray(allowed)) return false;
  return (allowed as readonly string[]).includes(view);
}

export function getDefaultViewForRole(role: Role | null | undefined): AppView {
  if (!role || !Object.prototype.hasOwnProperty.call(ROLE_DEFAULT_VIEW, role)) {
    return 'pos';
  }
  return ROLE_DEFAULT_VIEW[role];
}

export function getAllowedViewsForRole(role: Role | null | undefined): readonly AppView[] {
  if (!role || !Object.prototype.hasOwnProperty.call(ROLE_ALLOWED_VIEWS, role)) {
    return [];
  }
  return ROLE_ALLOWED_VIEWS[role];
}

export function validateAndSanitizeView(
  role: Role | null | undefined,
  requestedView: string | null | undefined
): AppView {
  if (!role || !Object.prototype.hasOwnProperty.call(ROLE_DEFAULT_VIEW, role)) {
    return 'pos';
  }
  if (requestedView && isViewAllowedForRole(role, requestedView)) {
    return requestedView as AppView;
  }
  return getDefaultViewForRole(role);
}

export interface User {
  id: string;
  username: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: number;
  phone?: string;
  avatar_url?: string;
  permissions?: string[];
  created_at?: string;
}

export interface Subcategory {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  description?: string;
  is_active: number;
  product_count?: number;
  created_at?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  is_active?: number;
  product_count?: number;
  subcategories?: Subcategory[];
}

export interface Brand {
  id: string;
  name: string;
  country?: string;
}

export interface Variant {
  id: string;
  product_id: string;
  sku: string;
  barcode?: string;
  size: string;
  color: string;
  color_code?: string;
  variant_name?: string;
  attributes?: Record<string, any> | string;
  purchase_price?: number;
  selling_price: number;
  stock_quantity?: number;
  location?: string;
  min_threshold?: number;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description?: string;
  category_id?: string;
  category_name?: string;
  category_slug?: string;
  subcategory_id?: string;
  subcategory_name?: string;
  subcategory_slug?: string;
  brand_id?: string;
  brand_name?: string;
  supplier_id?: string;
  supplier_name?: string;
  purchase_price?: number;
  selling_price: number;
  wholesale_price?: number;
  tax_rate?: number;
  min_stock_level: number;
  pack_size?: number;
  pack_unit?: string;
  image_url?: string;
  status: 'active' | 'archived' | 'draft' | 'pending_approval' | 'rejected';
  is_simple?: number | boolean;
  season?: string;
  collection?: string;
  gender?: string;
  material?: string;
  attributes?: Record<string, any> | string;
  created_by?: string;
  created_by_name?: string;
  approved_by?: string;
  approved_by_name?: string;
  approved_at?: string;
  rejection_reason?: string;
  total_stock?: number;
  variants: Variant[];
  created_at: string;
}

export interface InventoryItem {
  inventory_id: string;
  variant_id: string;
  product_id: string;
  product_name: string;
  image_url?: string;
  product_status: string;
  sku: string;
  barcode?: string;
  size: string;
  color: string;
  color_code?: string;
  quantity: number;
  location: string;
  min_threshold: number;
  variant_price: number;
  variant_cost?: number;
  category_name?: string;
  brand_name?: string;
  updated_at: string;
}

export interface InventoryBatch {
  batch_number: string;
  variant_id: string;
  inventory_id: string;
  product_id: string;
  sku: string;
  barcode?: string;
  size: string;
  color: string;
  color_code?: string | null;
  variant_name: string;
  quantity: number;
  cost_price: number;
  selling_price: number;
  min_threshold: number;
  location: string;
  updated_at: string;
}

export interface ParentInventoryProduct {
  product_id: string;
  product_name: string;
  category_id?: string;
  category_name: string;
  subcategory_name?: string;
  brand_name?: string;
  image_url?: string | null;
  is_simple: boolean;
  product_status: string;
  quantity: number;
  total_quantity: number;
  min_threshold: number;
  cost_price: number;
  selling_price: number;
  status: 'low_stock' | 'healthy';
  batch_count: number;
  batch_number: string;
  batches: InventoryBatch[];
}

export interface InventoryStats {
  total_products: number;
  total_value: number;
  total_cost_value: number;
  low_stock_count: number;
  slow_moving_count: number;
  total_stock: number;
  total_variants: number;
}

export interface SlowMovingInventoryItem {
  product_id: string;
  product_name: string;
  image_url?: string;
  category: string;
  stock_quantity: number;
  selling_price: number;
  units_sold: number;
}

export interface InventoryMovement {
  id: string;
  variant_id: string;
  sku: string;
  barcode?: string;
  size: string;
  color: string;
  product_name: string;
  image_url?: string;
  user_name?: string;
  previous_quantity: number;
  quantity_changed: number;
  new_quantity: number;
  movement_type: 'sale' | 'adjustment' | 'received' | 'transfer' | 'damage' | 'return';
  reason: string;
  reference_id?: string;
  created_at: string;
}

export interface Customer {
  id: string;
  full_name: string;
  phone?: string;
  email?: string;
  address?: string;
  birthday?: string;
  loyalty_points: number;
  total_spent: number;
  notes?: string;
  created_at: string;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  variant_id: string;
  product_name: string;
  variant_details: string;
  quantity: number;
  unit_price: number;
  cost_price?: number;
  unit_cost_at_sale?: number;
  discount: number;
  total: number;
  refunded_quantity?: number;
  remaining_quantity?: number;
  net_quantity?: number;
  net_revenue?: number;
  net_cogs?: number;
  net_profit?: number;
}

export interface Sale {
  id: string;
  receipt_number: string;
  cashier_id: string;
  cashier_name?: string;
  customer_id?: string;
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  subtotal: number;
  discount_amount: number;
  discount_type: 'fixed' | 'percentage';
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  payment_status: 'completed' | 'refunded' | 'partial_refund' | 'voided' | 'cancelled';
  payment_method: string;
  payment_channel_id?: string | null;
  payment_channel_name?: string | null;
  payment_reference?: string | null;
  notes?: string;
  is_refunded: number;
  refunded_amount: number;
  item_count?: number;
  original_items_sold?: number;
  refunded_items_qty?: number;
  net_items_sold?: number;
  original_net_revenue?: number;
  refunded_net_revenue?: number;
  net_revenue?: number;
  original_cogs?: number;
  returned_cogs?: number;
  net_cogs?: number;
  net_profit?: number;
  refunded_vat_amount?: number;
  net_vat_amount?: number;
  net_total_amount?: number;
  created_at: string;
}

export interface SalesLedgerKpis {
  total_sales: number;
  total_records?: number;
  refunded_sales?: number;
  revenue: number;
  items_sold: number;
  avg_transaction: number;
}

export interface Supplier {
  id: string;
  company_name: string;
  contact_person?: string;
  phone?: string;
  email?: string;
  address?: string;
  products_supplied?: string;
  tin?: string | null;
  account_number?: string | null;
  lead_time_days?: number;
  is_active?: number;
  balance_due: number;
  product_count?: number;
  orders_count?: number;
  total_spent?: number;
  delivered_in_full_percent?: number;
  created_at: string;
}

export interface PurchaseOrderItem {
  id: string;
  po_id: string;
  variant_id?: string | null;
  item_name?: string | null;
  item_sku?: string | null;
  is_custom?: number;
  product_name?: string | null;
  variant_sku?: string | null;
  size?: string | null;
  color?: string | null;
  batch_number?: string | null;
  expiry_date?: string | null;
  selling_price?: number;
  quantity_ordered: number;
  quantity_received: number;
  unit_cost: number;
  total_cost: number;
}

export interface PurchaseOrder {
  id: string;
  order_number: string;
  supplier_id: string;
  supplier_name?: string;
  supplier_email?: string;
  status: 'draft' | 'ordered' | 'pending' | 'partial' | 'received' | 'cancelled';
  payment_terms?: 'cash' | 'credit';
  subtotal?: number;
  include_vat?: number;
  vat_amount?: number;
  total_cost: number;
  paid_amount?: number;
  due_date?: string | null;
  supplier_invoice_number?: string | null;
  expected_date?: string;
  received_date?: string;
  email_sent_at?: string | null;
  email_recipient?: string | null;
  created_by_name?: string;
  item_count?: number;
  items?: PurchaseOrderItem[];
  notes?: string;
  created_at: string;
}

export interface LowStockOrderSuggestion {
  product_id: string;
  product_name: string;
  default_variant_id?: string | null;
  sku?: string | null;
  on_hand: number;
  low_stock_limit: number;
  sold_60d?: number;
  sells_per_day?: number;
  cover_left_days?: number | null;
  target_cover_days?: number;
  target_stock_units?: number;
  lead_time_days?: number;
  supplier_id?: string | null;
  supplier_name?: string | null;
  pack_size?: number;
  pack_unit?: string;
  order_needed_units?: number;
  order_packs?: number;
  status?: 'out_of_stock' | 'critical' | 'getting_low';
  suggested_order: number;
  selling_price: number;
  purchase_price: number;
}

export interface CustomerRequestItem {
  id: string;
  item_name: string;
  notes?: string | null;
  request_count: number;
  status: 'pending' | 'stocked' | 'dismissed';
  created_at: string;
}

export interface SupplierPayableRow {
  supplier_id: string;
  supplier_name: string;
  purchases_count: number;
  billed: number;
  paid: number;
  still_owed: number;
  overdue_amount: number;
  earliest_due_date?: string | null;
}

export interface StoreAsset {
  id: string;
  asset_tag: string;
  name: string;
  category: string;
  serial_number?: string | null;
  purchase_date?: string | null;
  purchase_cost: number;
  current_value?: number | null;
  condition: 'new' | 'good' | 'fair' | 'needs_repair' | 'retired';
  location?: string | null;
  assigned_to?: string | null;
  notes?: string | null;
  status: 'active' | 'maintenance' | 'disposed';
  registered_by_id?: string | null;
  registered_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Expense {
  id: string;
  category_id: string;
  category_name?: string;
  title: string;
  description?: string;
  amount: number;
  payment_method: string;
  expense_date: string;
  recorded_by_name?: string;
  created_at: string;
}

export interface Shift {
  id: string;
  user_id: string;
  start_time: string;
  end_time?: string;
  starting_cash: number;
  ending_cash?: number;
  cash_sales: number;
  card_sales: number;
  total_sales: number;
  status: 'active' | 'closed';
  notes?: string;
}

export interface CashSession {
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

export interface BusinessSettings {
  id: string;
  business_name: string;
  tagline?: string;
  phone?: string;
  email?: string;
  address?: string;
  currency_code: string;
  currency_symbol: string;
  tax_rate: number;
  low_stock_threshold: number;
  receipt_header?: string;
  receipt_footer?: string;
  allow_negative_inventory: number;
  return_policy_days: number;
}

export interface PaymentChannel {
  id: string;
  code: string;
  name: string;
  kind: 'cash_drawer' | 'customer_credit' | 'mobile_wallet' | 'bank_account' | 'card' | 'other';
  provider?: string | null;
  account_number?: string | null;
  ask_reference: number;
  is_default: number;
  is_active: number;
  sort_order: number;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  is_read: number;
  link?: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  user_id?: string;
  user_name?: string;
  user_role?: string;
  action: string;
  entity_type: string;
  entity_id?: string;
  old_values?: string;
  new_values?: string;
  ip_address?: string;
  created_at: string;
}

// ==========================================
// REPORTS MODULE V2 TYPED INTERFACES
// ==========================================

export interface SalesReportGroupedBar {
  date: string;
  label: string;
  sales_count: number;
  revenue: number;
  cost: number;
  gross_profit: number;
  margin_percent: number;
}

export interface SalesReportBreakdownRow {
  date: string;
  label: string;
  sales_count: number;
  revenue: number;
  cost: number;
  gross_profit: number;
  margin_percent: number;
}

export interface SalesReportTopEarner {
  product_name: string;
  units_sold: number;
  revenue: number;
  gross_profit: number;
}

export interface SalesReportHourlyPoint {
  hour: string;
  hour_24: number;
  sales_count: number;
  revenue: number;
}

export interface SalesReportResponse {
  kpis: {
    total_revenue: number;
    total_gross_profit: number;
    avg_daily_sales: number;
    inclusive_days?: number;
    total_sales?: number;
    total_units_sold?: number;
  };
  grouped_bars: SalesReportGroupedBar[];
  breakdown_table: SalesReportBreakdownRow[];
  insights: {
    average_sale: number;
    items_per_sale: number;
    money_in_stock_nothing_sold: number;
    at_risk_dead_stock: number;
    pareto_insight: string;
    busiest_insight: string;
    distinct_sold_products?: number;
    unsold_products?: number;
    total_catalog_products?: number;
    top_earners: SalesReportTopEarner[];
    hourly_distribution: SalesReportHourlyPoint[];
  };
}

export interface PnlExpenseCategory {
  category: string;
  amount: number;
}

export interface PnlProductProfit {
  product_name: string;
  qty_sold: number;
  revenue: number;
  cost: number;
  gross_profit: number;
  margin_percent: number;
}

export interface PnlReportResponse {
  statement: {
    revenue: number;
    sales_count: number;
    cogs: number;
    gross_profit: number;
    gross_margin_percent: number;
    operating_expenses: number;
    wastage_written_off: number;
    net_profit: number;
    net_margin_percent: number;
  };
  where_expenses_went: PnlExpenseCategory[];
  profit_by_product: PnlProductProfit[];
}

export interface StockValueReportResponse {
  cost_of_stock_on_hand: number;
  value_at_retail: number;
  markup_if_all_sells: number;
  markup_on_cost_percent: number;
  total_units: number;
  total_products: number;
  dead_stock_value: number;
  dead_stock_units: number;
}

export interface ChannelBreakdownItem {
  channel: string;
  channel_key: string;
  sales_count: number;
  share_percent: number;
  collected: number;
  note?: string;
}

export interface ChannelsReportResponse {
  taken_in_total: number;
  channels: ChannelBreakdownItem[];
}

export interface ReceivableCustomer {
  customer_id: string;
  customer_name: string;
  phone?: string;
  email?: string;
  due_date: string;
  outstanding: number;
  is_overdue: boolean;
  days_overdue?: number;
}

export interface OwedToUsReportResponse {
  total_owed: number;
  receivables: ReceivableCustomer[];
}

export interface WastageReasonBreakdown {
  reason: string;
  units: number;
  cost: number;
}

export interface WastageReportResponse {
  period?: string;
  at_risk_value: number;
  at_risk_revenue: number;
  expired_not_written_off: number;
  written_off: number;
  total_lost: number;
  breakdown: WastageReasonBreakdown[];
}

