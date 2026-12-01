import { z } from 'zod';

export const openCashSessionSchema = {
  body: z
    .object({
      opening_float: z.coerce.number().min(0, 'Opening float cannot be negative').optional(),
      opening_cash_amount: z.coerce.number().min(0, 'Opening float cannot be negative').optional(),
      notes: z.string().max(500).optional().nullable()
    })
    .transform((data) => ({
      ...data,
      opening_float: data.opening_float ?? data.opening_cash_amount ?? 1000.0
    }))
};

export const closeCashSessionSchema = {
  body: z.object({
    closing_cash: z.coerce.number().min(0, 'Closing cash cannot be negative').optional(),
    closing_amount: z.coerce.number().min(0, 'Closing cash cannot be negative').optional(),
    counted_cash: z.coerce.number().min(0, 'Counted cash cannot be negative').optional(),
    notes: z.string().max(500).optional().nullable()
  }).refine(
    (data) => data.closing_cash !== undefined || data.closing_amount !== undefined || data.counted_cash !== undefined,
    {
      message: 'Either closing_cash, closing_amount, or counted_cash must be provided'
    }
  )
};

export type OpenCashSessionInput = z.infer<typeof openCashSessionSchema.body>;
export type CloseCashSessionInput = z.infer<typeof closeCashSessionSchema.body>;
