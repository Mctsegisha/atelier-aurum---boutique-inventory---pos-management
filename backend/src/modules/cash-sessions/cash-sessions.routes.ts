import { Router } from 'express';
import { cashSessionsController } from './cash-sessions.controller.js';
import { authenticateUser } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/authorize.js';
import { validateRequest } from '../../middleware/validate.js';
import { openCashSessionSchema, closeCashSessionSchema } from './cash-sessions.schemas.js';

const router = Router();

// Strictly restrict Cash Management to Admin and Sales roles (403 Forbidden for Store Person & others)
router.use(authenticateUser, requireRole(['admin', 'sales']));

router.get('/', cashSessionsController.getSessionData);
router.get('/active', cashSessionsController.getActiveSession);
router.post('/open', validateRequest(openCashSessionSchema), cashSessionsController.openSession);
router.post('/:id/close', validateRequest(closeCashSessionSchema), cashSessionsController.closeSession);
router.post('/close', validateRequest(closeCashSessionSchema), cashSessionsController.closeSession);

export default router;
