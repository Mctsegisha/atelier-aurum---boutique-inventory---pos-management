import { AssetsRepository, assetsRepository } from './assets.repository.js';
import { CreateAssetInput, UpdateAssetInput } from './assets.schemas.js';
import { generateId } from '../../utils/idGenerator.js';
import { auditService } from '../audit/audit.service.js';
import { AuthUser } from '../../middleware/authenticate.js';
import { NotFoundError, BadRequestError } from '../../errors/AppError.js';

export class AssetsService {
  constructor(private readonly repo: AssetsRepository = assetsRepository) {}

  public getAssets(filters?: { category?: string; status?: string; search?: string }) {
    const assets = this.repo.getAll(filters);
    const totalCount = assets.length;
    const totalPurchaseValue = assets.reduce((sum, a) => sum + Number(a.purchase_cost || 0), 0);
    const totalCurrentValue = assets.reduce((sum, a) => sum + Number(a.current_value ?? a.purchase_cost ?? 0), 0);
    const activeCount = assets.filter(a => a.status === 'active').length;
    const maintenanceCount = assets.filter(a => a.status === 'maintenance' || a.condition === 'needs_repair').length;

    return {
      assets,
      summary: {
        total_count: totalCount,
        total_purchase_value: Math.round(totalPurchaseValue * 100) / 100,
        total_current_value: Math.round(totalCurrentValue * 100) / 100,
        active_count: activeCount,
        maintenance_count: maintenanceCount
      }
    };
  }

  public registerAsset(user: AuthUser, input: CreateAssetInput) {
    const id = generateId('ast');
    const year = new Date().getFullYear();
    const randomTag = `AST-${year}-${Math.floor(1000 + Math.random() * 9000)}`;
    const assetTag = (input.asset_tag && input.asset_tag.trim()) || randomTag;

    const existingTag = this.repo.getByTag(assetTag);
    if (existingTag) {
      throw new BadRequestError(`Asset tag "${assetTag}" is already registered.`);
    }

    const created = this.repo.create({
      id,
      asset_tag: assetTag,
      name: input.name.trim(),
      category: input.category.trim(),
      serial_number: input.serial_number?.trim() || null,
      purchase_date: input.purchase_date || null,
      purchase_cost: Number(input.purchase_cost || 0),
      current_value: input.current_value !== undefined && input.current_value !== null ? Number(input.current_value) : Number(input.purchase_cost || 0),
      condition: input.condition || 'good',
      location: input.location?.trim() || null,
      assigned_to: input.assigned_to?.trim() || null,
      notes: input.notes?.trim() || null,
      status: input.status || 'active',
      registered_by_id: user.id
    });

    auditService.log(user.id, 'REGISTER_ASSET', 'ASSET', id, {
      asset_tag: assetTag,
      name: input.name,
      category: input.category,
      purchase_cost: input.purchase_cost
    });

    return created;
  }

  public updateAsset(id: string, user: AuthUser, input: UpdateAssetInput) {
    const existing = this.repo.getById(id);
    if (!existing) {
      throw new NotFoundError('Registered asset not found.');
    }

    if (input.asset_tag && input.asset_tag.trim().toLowerCase() !== existing.asset_tag.toLowerCase()) {
      const duplicate = this.repo.getByTag(input.asset_tag.trim());
      if (duplicate) {
        throw new BadRequestError(`Asset tag "${input.asset_tag}" is already in use.`);
      }
    }

    const updated = this.repo.update(id, input as any);
    auditService.log(user.id, 'UPDATE_ASSET', 'ASSET', id, input);
    return updated;
  }

  public deleteAsset(id: string, user: AuthUser) {
    const existing = this.repo.getById(id);
    if (!existing) {
      throw new NotFoundError('Registered asset not found.');
    }

    this.repo.delete(id);
    auditService.log(user.id, 'DELETE_ASSET', 'ASSET', id, { asset_tag: existing.asset_tag, name: existing.name });
    return { message: 'Asset record deleted.' };
  }
}

export const assetsService = new AssetsService();
