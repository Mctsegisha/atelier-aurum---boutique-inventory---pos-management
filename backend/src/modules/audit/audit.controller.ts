import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../middleware/authenticate.js';
import { auditService, AuditService } from './audit.service.js';

export class AuditController {
  constructor(private readonly service: AuditService = auditService) {}

  public getLogs = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const {
        limit = '150',
        action,
        action_type,
        entityType,
        from,
        to,
        startDate,
        endDate,
        search
      } = req.query;
      const logs = this.service.getLogs({
        limit: Number(limit),
        action: (action_type || action) as string | undefined,
        entityType: entityType as string | undefined,
        from: (from || startDate) as string | undefined,
        to: (to || endDate) as string | undefined,
        search: search as string | undefined
      });
      res.json(logs);
    } catch (err) {
      next(err);
    }
  };

  public getNotifications = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const notifications = this.service.getNotifications();
      res.json(notifications);
    } catch (err) {
      next(err);
    }
  };

  public markRead = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      this.service.markNotificationRead(id);
      res.json({ message: 'Notification marked as read.' });
    } catch (err) {
      next(err);
    }
  };

  public markAllRead = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      this.service.markAllNotificationsRead();
      res.json({ message: 'All notifications marked as read.' });
    } catch (err) {
      next(err);
    }
  };
}

export const auditController = new AuditController();

