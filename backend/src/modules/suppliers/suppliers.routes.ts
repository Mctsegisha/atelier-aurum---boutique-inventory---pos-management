import { Router } from 'express';
import { suppliersController } from './suppliers.controller.js';
import { authenticateUser } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/authorize.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  createSupplierSchema,
  updateSupplierSchema,
  createPoSchema,
  receivePoSchema,
  recordPoPaymentSchema,
  sendPoEmailSchema,
  quickCreateProductSchema,
  createCustomerRequestSchema
} from './suppliers.schemas.js';

const router = Router();

// Suppliers directory
router.get('/', authenticateUser, requireRole(['admin', 'store_person']), suppliersController.getSuppliers);
router.post('/', authenticateUser, requireRole(['admin', 'store_person']), validateRequest(createSupplierSchema), suppliersController.createSupplier);
router.put('/:id', authenticateUser, requireRole(['admin', 'store_person']), validateRequest(updateSupplierSchema), suppliersController.updateSupplier);
router.patch('/:id/toggle-active', authenticateUser, requireRole(['admin', 'store_person']), suppliersController.toggleSupplierActive);

// What to order & Who I owe
router.get('/what-to-order', authenticateUser, requireRole(['admin', 'store_person']), suppliersController.getWhatToOrder);
router.get('/who-i-owe', authenticateUser, requireRole(['admin', 'store_person']), suppliersController.getWhoIOwe);

// Customer walk-away requests
router.post('/customer-requests', authenticateUser, requireRole(['admin', 'store_person', 'sales']), validateRequest(createCustomerRequestSchema), suppliersController.createCustomerRequest);
router.post('/customer-requests/:id/stock', authenticateUser, requireRole(['admin', 'store_person']), suppliersController.stockCustomerRequest);
router.post('/customer-requests/:id/dismiss', authenticateUser, requireRole(['admin', 'store_person']), suppliersController.dismissCustomerRequest);

// Inline quick-add product during purchase creation (Admin only)
router.post('/quick-product', authenticateUser, requireRole(['admin']), validateRequest(quickCreateProductSchema), suppliersController.quickCreateProduct);

// Purchase Orders (creation, cancellation, and payment recording restricted to Admin)
router.get('/purchase-orders/all', authenticateUser, requireRole(['admin', 'store_person']), suppliersController.getPurchaseOrders);
router.post('/purchase-orders', authenticateUser, requireRole(['admin']), validateRequest(createPoSchema), suppliersController.createPurchaseOrder);
router.post('/purchase-orders/:id/receive', authenticateUser, requireRole(['admin', 'store_person']), validateRequest(receivePoSchema), suppliersController.receivePurchaseOrder);
router.post('/purchase-orders/:id/cancel', authenticateUser, requireRole(['admin']), suppliersController.cancelPurchaseOrder);
router.post('/purchase-orders/:id/payment', authenticateUser, requireRole(['admin']), validateRequest(recordPoPaymentSchema), suppliersController.recordPoPayment);
router.post('/purchase-orders/:id/send-email', authenticateUser, requireRole(['admin', 'store_person']), validateRequest(sendPoEmailSchema), suppliersController.sendPurchaseOrderEmail);

export default router;
