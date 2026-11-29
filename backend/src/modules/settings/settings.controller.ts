import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../middleware/authenticate.js';
import { settingsService, SettingsService } from './settings.service.js';
import { BackupRange } from './settings.repository.js';

export class SettingsController {
  constructor(private readonly service: SettingsService = settingsService) {}

  public getSettings = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json(this.service.getSettings());
    } catch (err) {
      next(err);
    }
  };

  public updateSettings = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json(this.service.updateSettings(req.user!, req.body));
    } catch (err) {
      next(err);
    }
  };

  public exportBackup = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const range = (req.query.range as BackupRange) || 'daily';
      const startDate = req.query.start_date as string | undefined;
      const endDate = req.query.end_date as string | undefined;
      const backup = this.service.exportBackup(req.user!, range, startDate, endDate);
      res.json(backup);
    } catch (err) {
      next(err);
    }
  };

  public restoreBackup = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = this.service.restoreBackup(req.user!, req.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  };

  public getPaymentChannels = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const activeOnly = req.query.active === 'true';
      res.json(this.service.getPaymentChannels(activeOnly));
    } catch (err) {
      next(err);
    }
  };

  public createPaymentChannel = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.status(201).json(this.service.createPaymentChannel(req.user!, req.body));
    } catch (err) {
      next(err);
    }
  };

  public toggleRetirePaymentChannel = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      res.json(this.service.toggleRetirePaymentChannel(id, req.user!));
    } catch (err) {
      next(err);
    }
  };
}

export const settingsController = new SettingsController();
