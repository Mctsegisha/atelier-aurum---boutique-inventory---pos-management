import { z } from 'zod';

export const updateSettingsSchema = {
  body: z.object({
    business_name: z.string().min(1).max(100).optional(),
    tagline: z.string().max(200).optional().nullable(),
    phone: z.string().max(30).optional().nullable(),
    email: z.string().email().optional().nullable().or(z.literal('')),
    address: z.string().max(255).optional().nullable(),
    currency_code: z.string().max(10).optional(),
    currency_symbol: z.string().max(5).optional(),
    tax_rate: z.coerce.number().min(0).max(1).optional(),
    low_stock_threshold: z.coerce.number().int().min(0).optional(),
    receipt_header: z.string().max(500).optional().nullable(),
    receipt_footer: z.string().max(500).optional().nullable(),
    allow_negative_inventory: z.union([z.boolean(), z.number(), z.string()]).optional(),
    return_policy_days: z.coerce.number().int().min(0).optional()
  })
};

export const backupQuerySchema = {
  query: z.object({
    range: z.enum(['daily', 'weekly', 'monthly', 'custom', 'all']).default('daily'),
    start_date: z.string().optional(),
    end_date: z.string().optional()
  })
};

export const restoreBackupSchema = {
  body: z.object({
    version: z.string().optional(),
    exported_at: z.string().optional(),
    data: z.record(z.string(), z.array(z.record(z.string(), z.any())))
  })
};

export const createPaymentChannelSchema = {
  body: z.object({
    code: z.string().max(60).optional(),
    name: z.string().min(1, 'Channel name is required').max(100),
    short_name: z.string().max(60).optional().nullable(),
    kind: z.enum(['cash_drawer', 'customer_credit', 'mobile_wallet', 'bank_account', 'card', 'other']).default('bank_account'),
    provider: z.string().max(80).optional().nullable(),
    account_number: z.string().max(80).optional().nullable(),
    account_or_merchant_number: z.string().max(80).optional().nullable(),
    ask_reference: z.union([z.boolean(), z.number().int().min(0).max(1)]).optional().default(false)
  })
};
