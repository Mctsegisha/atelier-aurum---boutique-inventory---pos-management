import { z } from 'zod';

export const createAssetSchema = {
  body: z.object({
    asset_tag: z.string().min(1, 'Asset tag is required').max(50).optional(),
    name: z.string().min(1, 'Asset name is required').max(150),
    category: z.string().min(1, 'Category is required').max(80),
    serial_number: z.string().max(100).optional().nullable(),
    purchase_date: z.string().max(30).optional().nullable(),
    purchase_cost: z.coerce.number().min(0, 'Purchase cost must be non-negative').default(0),
    current_value: z.coerce.number().min(0).optional().nullable(),
    condition: z.enum(['new', 'good', 'fair', 'needs_repair', 'retired']).default('good'),
    location: z.string().max(120).optional().nullable(),
    assigned_to: z.string().max(100).optional().nullable(),
    notes: z.string().max(500).optional().nullable(),
    status: z.enum(['active', 'maintenance', 'disposed']).default('active')
  })
};

export const updateAssetSchema = {
  body: z.object({
    asset_tag: z.string().min(1).max(50).optional(),
    name: z.string().min(1).max(150).optional(),
    category: z.string().min(1).max(80).optional(),
    serial_number: z.string().max(100).optional().nullable(),
    purchase_date: z.string().max(30).optional().nullable(),
    purchase_cost: z.coerce.number().min(0).optional(),
    current_value: z.coerce.number().min(0).optional().nullable(),
    condition: z.enum(['new', 'good', 'fair', 'needs_repair', 'retired']).optional(),
    location: z.string().max(120).optional().nullable(),
    assigned_to: z.string().max(100).optional().nullable(),
    notes: z.string().max(500).optional().nullable(),
    status: z.enum(['active', 'maintenance', 'disposed']).optional()
  })
};

export type CreateAssetInput = z.infer<typeof createAssetSchema.body>;
export type UpdateAssetInput = z.infer<typeof updateAssetSchema.body>;
