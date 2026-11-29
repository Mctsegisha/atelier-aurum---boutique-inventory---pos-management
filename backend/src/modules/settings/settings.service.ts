import { SettingsRepository, settingsRepository, BackupRange } from './settings.repository.js';
import { auditService } from '../audit/audit.service.js';
import { AuthUser } from '../../middleware/authenticate.js';
import { BadRequestError, NotFoundError } from '../../errors/AppError.js';
import { generateId } from '../../utils/idGenerator.js';

export class SettingsService {
  constructor(private readonly repo: SettingsRepository = settingsRepository) {}

  public getSettings() {
    return this.repo.get();
  }

  public updateSettings(user: AuthUser, body: any) {
    const updated = this.repo.update(body);
    auditService.log(user.id, 'UPDATE_SETTINGS', 'SETTINGS', updated?.id || 'cfg_default', body);
    return updated;
  }

  public exportBackup(user: AuthUser, range: BackupRange, startDate?: string, endDate?: string) {
    if (range === 'custom' && !startDate && !endDate) {
      throw new BadRequestError('Please provide at least a start date or end date for a custom backup range.');
    }
    const backup = this.repo.exportBackup(range, startDate, endDate);
    auditService.log(user.id, 'DATA_BACKUP', 'SETTINGS', 'backup', {
      range,
      start_date: startDate || null,
      end_date: endDate || null,
      counts: backup.counts
    });
    return backup;
  }

  public restoreBackup(user: AuthUser, payload: { data: Record<string, any[]> }) {
    if (!payload?.data || typeof payload.data !== 'object') {
      throw new BadRequestError('Invalid backup file format: missing data object.');
    }
    const result = this.repo.restoreBackup(payload.data);
    auditService.log(user.id, 'RESTORE_BACKUP', 'SETTINGS', 'restore', result);
    return {
      success: true,
      message: `Backup restored successfully (${result.total_rows_restored} records across ${result.restored_tables} tables).`,
      ...result
    };
  }

  public getPaymentChannels(activeOnly = false) {
    return this.repo.getPaymentChannels(activeOnly);
  }

  public createPaymentChannel(
    user: AuthUser,
    body: {
      code?: string;
      name: string;
      short_name?: string | null;
      kind: string;
      provider?: string | null;
      account_number?: string | null;
      account_or_merchant_number?: string | null;
      ask_reference?: boolean | number;
    }
  ) {
    const slug = body.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const code = (body.code && body.code.trim()) || `${slug}_${Date.now().toString().slice(-4)}`;
    const askRef = typeof body.ask_reference === 'boolean' ? (body.ask_reference ? 1 : 0) : Number(body.ask_reference || 0);
    const resolvedAccountOrMerchant = (body.account_or_merchant_number ?? body.account_number)?.trim() || null;

    const channel = this.repo.createOrReactivatePaymentChannel({
      id: generateId('ch'),
      code,
      name: body.name.trim(),
      kind: body.kind,
      provider: body.provider?.trim() || body.short_name?.trim() || null,
      account_number: resolvedAccountOrMerchant,
      ask_reference: askRef
    });

    auditService.log(user.id, 'ADD_PAYMENT_CHANNEL', 'PAYMENT_CHANNEL', channel?.id || code, {
      name: body.name,
      kind: body.kind,
      code
    });
    return channel;
  }

  public toggleRetirePaymentChannel(id: string, user: AuthUser) {
    const existing = this.repo.getPaymentChannelById(id);
    if (!existing) {
      throw new NotFoundError('Payment channel not found.');
    }
    if (Number(existing.is_default || 0) === 1) {
      throw new BadRequestError('The default Cash drawer channel cannot be retired.');
    }
    const nextActive = Number(existing.is_active ?? 1) === 1 ? 0 : 1;
    const updated = this.repo.setPaymentChannelActive(id, nextActive);
    auditService.log(user.id, nextActive ? 'ACTIVATE_PAYMENT_CHANNEL' : 'RETIRE_PAYMENT_CHANNEL', 'PAYMENT_CHANNEL', id, {
      name: existing.name,
      is_active: nextActive
    });
    return updated;
  }
}

export const settingsService = new SettingsService();
