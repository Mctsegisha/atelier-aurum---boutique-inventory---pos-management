import { SettingsRepository, settingsRepository, BackupRange } from './settings.repository.js';
import { auditService } from '../audit/audit.service.js';
import { AuthUser } from '../../middleware/authenticate.js';
import { BadRequestError } from '../../errors/AppError.js';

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
}

export const settingsService = new SettingsService();
