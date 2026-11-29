import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../middleware/authenticate.js';
import { suppliersService, SuppliersService } from './suppliers.service.js';

export class SuppliersController {
  constructor(private readonly service: SuppliersService = suppliersService) {}

  public getSuppliers = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json(this.service.getSuppliers());
    } catch (err) {
      next(err);
    }
  };

  public createSupplier = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.status(201).json(this.service.createSupplier(req.user!, req.body));
    } catch (err) {
      next(err);
    }
  };

  public updateSupplier = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      res.json(this.service.updateSupplier(id, req.user!, req.body));
    } catch (err) {
      next(err);
    }
  };

  public toggleSupplierActive = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      res.json(this.service.toggleSupplierActive(id, req.user!));
    } catch (err) {
      next(err);
    }
  };

  public getPurchaseOrders = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json(this.service.getPurchaseOrders());
    } catch (err) {
      next(err);
    }
  };

  public createPurchaseOrder = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.status(201).json(this.service.createPurchaseOrder(req.user!, req.body));
    } catch (err) {
      next(err);
    }
  };

  public receivePurchaseOrder = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      res.json(this.service.receivePurchaseOrder(id, req.user!, req.body));
    } catch (err) {
      next(err);
    }
  };

  public cancelPurchaseOrder = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      res.json(this.service.cancelPurchaseOrder(id, req.user!));
    } catch (err) {
      next(err);
    }
  };

  public recordPoPayment = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      res.json(this.service.recordPoPayment(id, req.user!, req.body));
    } catch (err) {
      next(err);
    }
  };

  public sendPurchaseOrderEmail = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      res.json(this.service.sendPurchaseOrderEmail(id, req.user!, req.body));
    } catch (err) {
      next(err);
    }
  };

  public getWhatToOrder = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json(this.service.getWhatToOrder());
    } catch (err) {
      next(err);
    }
  };

  public getWhoIOwe = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json(this.service.getWhoIOwe());
    } catch (err) {
      next(err);
    }
  };

  public createCustomerRequest = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.status(201).json(this.service.createCustomerRequest(req.user!, req.body));
    } catch (err) {
      next(err);
    }
  };

  public stockCustomerRequest = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      res.json(this.service.resolveCustomerRequest(id, 'stocked', req.user!));
    } catch (err) {
      next(err);
    }
  };

  public dismissCustomerRequest = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      res.json(this.service.resolveCustomerRequest(id, 'dismissed', req.user!));
    } catch (err) {
      next(err);
    }
  };

  public quickCreateProduct = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.status(201).json(this.service.quickCreateProduct(req.user!, req.body));
    } catch (err) {
      next(err);
    }
  };
}

export const suppliersController = new SuppliersController();
