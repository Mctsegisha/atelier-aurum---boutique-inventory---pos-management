import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../middleware/authenticate.js';
import { assetsService, AssetsService } from './assets.service.js';

export class AssetsController {
  constructor(private readonly service: AssetsService = assetsService) {}

  public getAssets = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const filters = {
        category: req.query.category as string | undefined,
        status: req.query.status as string | undefined,
        search: req.query.search as string | undefined
      };
      const result = this.service.getAssets(filters);
      res.json(result);
    } catch (err) {
      next(err);
    }
  };

  public registerAsset = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const asset = this.service.registerAsset(req.user!, req.body);
      res.status(201).json(asset);
    } catch (err) {
      next(err);
    }
  };

  public updateAsset = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const updated = this.service.updateAsset(req.params.id, req.user!, req.body);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  };

  public deleteAsset = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = this.service.deleteAsset(req.params.id, req.user!);
      res.json(result);
    } catch (err) {
      next(err);
    }
  };
}

export const assetsController = new AssetsController();
