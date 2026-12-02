import { Router } from 'express';
import { reportsController } from './reports.controller.js';
import { authenticateUser } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/authorize.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  dashboardQuerySchema,
  salesReportQuerySchema,
  pnlReportQuerySchema,
  channelsReportQuerySchema,
  settleCreditSchema,
  wastageReportQuerySchema
} from './reports.schemas.js';

const router = Router();

router.get('/sales', authenticateUser, requireRole(['admin']), validateRequest(salesReportQuerySchema), reportsController.getSalesReport);
router.get('/pnl', authenticateUser, requireRole(['admin']), validateRequest(pnlReportQuerySchema), reportsController.getPnlReport);
router.get('/stock-value', authenticateUser, requireRole(['admin']), reportsController.getStockValueReport);
router.get('/channels', authenticateUser, requireRole(['admin']), validateRequest(channelsReportQuerySchema), reportsController.getChannelsReport);
router.get('/owed-to-us', authenticateUser, requireRole(['admin']), reportsController.getOwedToUsReport);
router.post('/settle-credit', authenticateUser, requireRole(['admin']), validateRequest(settleCreditSchema), reportsController.settleCustomerCredit);
router.get('/wastage', authenticateUser, requireRole(['admin']), validateRequest(wastageReportQuerySchema), reportsController.getWastageReport);
router.get('/turnover', authenticateUser, requireRole(['admin', 'store_person']), validateRequest(dashboardQuerySchema), reportsController.getTurnoverReport);
router.get('/dashboard', authenticateUser, requireRole(['admin', 'store_person']), validateRequest(dashboardQuerySchema), reportsController.getDashboard);

export default router;
