import { z } from 'zod';

export const createSupplierSchema = {
  body: z.object({
    company_name: z.string().min(1, 'Supplier name is required').max(100),
    contact_person: z.string().max(100).optional().nullable(),
    phone: z.string().max(30).optional().nullable(),
    email: z.string().email().optional().nullable().or(z.literal('')),
    address: z.string().max(255).optional().nullable(),
    products_supplied: z.string().optional().nullable(),
    tin: z.string().max(60).optional().nullable(),
    account_number: z.string().max(60).optional().nullable(),
    lead_time_days: z.coerce.number().int().min(0).max(365).optional().default(7)
  })
};

export const updateSupplierSchema = {
  body: z.object({
    company_name: z.string().min(1).max(100).optional(),
    contact_person: z.string().max(100).optional().nullable(),
    phone: z.string().max(30).optional().nullable(),
    email: z.string().email().optional().nullable().or(z.literal('')),
    address: z.string().max(255).optional().nullable(),
    products_supplied: z.string().optional().nullable(),
    tin: z.string().max(60).optional().nullable(),
    account_number: z.string().max(60).optional().nullable(),
    lead_time_days: z.coerce.number().int().min(0).max(365).optional(),
    is_active: z.union([z.boolean(), z.number().int().min(0).max(1)]).optional(),
    balance_due: z.coerce.number().optional()
  })
};

export const createPoSchema = {
  body: z.object({
    supplier_id: z.string().min(1, 'Supplier is required'),
    status: z.enum(['draft', 'ordered', 'pending']).optional().default('ordered'),
    payment_terms: z.enum(['cash', 'credit']).optional().default('cash'),
    paid_amount: z.coerce.number().min(0).optional().default(0),
    due_date: z.string().optional().nullable(),
    include_vat: z.union([z.boolean(), z.number()]).optional().default(false),
    supplier_invoice_number: z.string().max(80).optional().nullable(),
    expected_date: z.string().optional().nullable(),
    notes: z.string().max(500).optional().nullable(),
    send_email: z.boolean().optional().default(false),
    recipient_email: z.string().email('Valid recipient email is required').optional().nullable().or(z.literal('')),
    items: z
      .array(
        z
          .object({
            is_custom: z.boolean().optional().default(false),
            variant_id: z.string().optional().nullable(),
            item_name: z.string().max(150).optional().nullable(),
            item_sku: z.string().max(80).optional().nullable(),
            batch_number: z.string().max(80).optional().nullable(),
            expiry_date: z.string().optional().nullable(),
            selling_price: z.coerce.number().min(0).optional().default(0),
            buying_price: z.coerce.number().min(0).optional(),
            quantity_ordered: z.coerce.number().int().positive(),
            unit_cost: z.coerce.number().min(0).optional().default(0)
          })
          .refine(
            (item) => (item.is_custom ? Boolean(item.item_name && item.item_name.trim()) : Boolean(item.variant_id && item.variant_id.trim())),
            { message: 'Each line item requires a variant_id or a custom item_name' }
          )
      )
      .min(1, 'At least one item is required in purchase order')
  })
};

export const receivePoSchema = {
  body: z
    .object({
      items: z
        .array(
          z.object({
            id: z.string().min(1),
            quantity_received: z.coerce.number().int().min(0)
          })
        )
        .optional()
    })
    .optional()
};

export const recordPoPaymentSchema = {
  body: z.object({
    amount: z.coerce.number().positive('Payment amount must be greater than zero'),
    notes: z.string().max(300).optional().nullable()
  })
};

export const sendPoEmailSchema = {
  body: z.object({
    to_email: z.string().email('Valid recipient email is required'),
    subject: z.string().min(1, 'Subject is required').max(200),
    message: z.string().min(1, 'Email message body is required').max(5000)
  })
};

export const quickCreateProductSchema = {
  body: z.object({
    name: z.string().min(1, 'Product name is required').max(200),
    category_id: z.string().optional().nullable(),
    selling_price: z.coerce.number().min(0).default(0),
    purchase_price: z.coerce.number().min(0).optional().default(0),
    min_stock_level: z.coerce.number().int().min(0).optional().default(5),
    sku: z.string().max(80).optional().nullable()
  })
};

export const createCustomerRequestSchema = {
  body: z.object({
    item_name: z.string().min(1, 'Item name is required').max(150),
    notes: z.string().max(300).optional().nullable()
  })
};
