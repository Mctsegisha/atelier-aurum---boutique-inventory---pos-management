import { Router } from 'express';
import { assetsController } from './assets.controller.js';
import { authenticateUser } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/authorize.js';
import { validateRequest } from '../../middleware/validate.js';
import { createAssetSchema, updateAssetSchema } from './assets.schemas.js';

const router = Router();

router.get('/', authenticateUser, requireRole(['admin', 'store_person']), assetsController.getAssets);
router.post('/', authenticateUser, requireRole(['admin', 'store_person']), validateRequest(createAssetSchema), assetsController.registerAsset);
router.put('/:id', authenticateUser, requireRole(['admin', 'store_person']), validateRequest(updateAssetSchema), assetsController.updateAsset);
router.delete('/:id', authenticateUser, requireRole(['admin', 'store_person']), assetsController.deleteAsset);

export default router;
