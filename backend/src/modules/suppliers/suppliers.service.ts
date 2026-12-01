import { SuppliersRepository, suppliersRepository } from './suppliers.repository.js';
import { db } from '../../database/connection.js';
import { generateId, generatePoNumber } from '../../utils/idGenerator.js';
import { auditService } from '../audit/audit.service.js';
import { NotFoundError, BadRequestError } from '../../errors/AppError.js';
import { AuthUser } from '../../middleware/authenticate.js';

export class SuppliersService {
  constructor(private readonly repo: SuppliersRepository = suppliersRepository) {}

  public getSuppliers() {
    return this.repo.getAll();
  }

  public createSupplier(user: AuthUser, body: any) {
    const id = generateId('s');
    const created = this.repo.create({
      id,
      companyName: body.company_name.trim(),
      contactPerson: body.contact_person,
      phone: body.phone,
      email: body.email,
      address: body.address,
      productsSupplied: body.products_supplied,
      tin: body.tin,
      accountNumber: body.account_number,
      leadTimeDays: body.lead_time_days !== undefined ? Number(body.lead_time_days) : 7
    });
    auditService.log(user.id, 'CREATE_SUPPLIER', 'SUPPLIER', id, { company_name: body.company_name });
    return created;
  }

  public updateSupplier(id: string, user: AuthUser, body: any) {
    const existing = this.repo.getById(id);
    if (!existing) {
      throw new NotFoundError('Supplier not found.');
    }
    const updated = this.repo.update(id, body);
    auditService.log(user.id, 'UPDATE_SUPPLIER', 'SUPPLIER', id, body);
    return updated;
  }

  public toggleSupplierActive(id: string, user: AuthUser) {
    const existing = this.repo.getById(id);
    if (!existing) {
      throw new NotFoundError('Supplier not found.');
    }
    const nextActive = Number(existing.is_active ?? 1) === 1 ? 0 : 1;
    const updated = this.repo.update(id, { is_active: nextActive });
    auditService.log(user.id, nextActive ? 'REACTIVATE_SUPPLIER' : 'DEACTIVATE_SUPPLIER', 'SUPPLIER', id, {
      is_active: nextActive
    });
    return updated;
  }

  public getPurchaseOrders() {
    return this.repo.getAllPurchaseOrders();
  }

  public createPurchaseOrder(user: AuthUser, body: any) {
    const {
      supplier_id,
      expected_date,
      notes,
      items,
      payment_terms = 'cash',
      due_date,
      include_vat = false,
      supplier_invoice_number
    } = body;

    const supplier = this.repo.getById(supplier_id);
    if (!supplier) {
      throw new NotFoundError('Selected supplier not found.');
    }

    const poId = generateId('po');
    const orderNumber = generatePoNumber();
    const rawStatus = body.status === 'draft' ? 'draft' : 'ordered';
    const isVatIncluded = Boolean(include_vat);

    let subtotalCents = 0;
    const normalizedItems = items.map((it: any) => {
      const qty = Number(it.quantity_ordered);
      const lineTotalCents = it.buying_price !== undefined
        ? Math.round(Number(it.buying_price) * 100)
        : Math.round(qty * Number(it.unit_cost || 0) * 100);
      const unitCostCents = qty > 0 ? Math.round(lineTotalCents / qty) : 0;
      subtotalCents += lineTotalCents;
      return {
        ...it,
        qty,
        unitCost: unitCostCents / 100,
        lineTotal: lineTotalCents / 100
      };
    });

    const subtotal = subtotalCents / 100;
    const vatCents = isVatIncluded ? Math.round(subtotalCents * 0.15) : 0;
    const vatAmount = vatCents / 100;
    const totalCents = subtotalCents + vatCents;
    const totalCost = totalCents / 100;
    const paidCents = payment_terms === 'cash'
      ? totalCents
      : Math.min(totalCents, Math.max(0, Math.round(Number(body.paid_amount || 0) * 100)));
    const paidAmount = paidCents / 100;

    this.repo.executeTransaction(() => {
      db.prepare(`
        INSERT INTO purchase_orders (
          id, order_number, supplier_id, status, payment_terms, subtotal, include_vat, vat_amount,
          total_cost, paid_amount, due_date, supplier_invoice_number, expected_date, created_by_id, notes
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        poId,
        orderNumber,
        supplier_id,
        rawStatus,
        payment_terms,
        subtotal,
        isVatIncluded ? 1 : 0,
        vatAmount,
        totalCost,
        paidAmount,
        payment_terms === 'credit' ? (due_date || null) : null,
        supplier_invoice_number?.trim() || null,
        expected_date || null,
        user.id,
        notes || null
      );

      const insertPoItem = db.prepare(`
        INSERT INTO purchase_order_items (
          id, po_id, variant_id, item_name, item_sku, is_custom, batch_number, expiry_date,
          selling_price, quantity_ordered, quantity_received, unit_cost, total_cost
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `);

      for (const it of normalizedItems) {
        const poiId = generateId('poi');
        const isCustom = Boolean(it.is_custom || !it.variant_id);
        insertPoItem.run(
          poiId,
          poId,
          isCustom ? null : it.variant_id,
          isCustom ? (it.item_name?.trim() || 'Custom Item') : null,
          isCustom ? (it.item_sku?.trim() || null) : null,
          isCustom ? 1 : 0,
          it.batch_number?.trim() || null,
          it.expiry_date || null,
          Number(it.selling_price || 0),
          it.qty,
          it.unitCost,
          it.lineTotal
        );
      }

      if (payment_terms === 'credit') {
        this.repo.recalculateSupplierBalance(supplier_id);
      }

      auditService.log(user.id, 'CREATE_PURCHASE_ORDER', 'PURCHASE_ORDER', poId, {
        orderNumber,
        supplier_id,
        payment_terms,
        subtotal,
        vatAmount,
        totalCost,
        paidAmount
      });
    });

    let emailStatus: {
      attempted: boolean;
      sent: boolean;
      recipient?: string | null;
      mailto_url?: string;
      error?: string;
    } = { attempted: false, sent: false };

    if (body.send_email) {
      emailStatus.attempted = true;
      const targetEmail = (body.recipient_email || supplier.email || '').trim();
      if (!targetEmail) {
        emailStatus.error = 'No supplier email address provided.';
      } else {
        try {
          const poItems = this.repo.getPurchaseOrderItems(poId);
          const itemLines = poItems.map((it: any, idx: number) => {
            const name = it.is_custom ? it.item_name || 'Custom Item' : it.product_name || 'Product';
            const batchInfo = it.batch_number ? ` | Batch: ${it.batch_number}` : '';
            const expInfo = it.expiry_date ? ` | Exp: ${String(it.expiry_date).slice(0, 10)}` : '';
            return `${idx + 1}. ${name} — Qty: ${it.quantity_ordered} @ ${Number(it.unit_cost).toFixed(2)} ETB (Line: ${Number(it.total_cost).toFixed(2)} ETB)${batchInfo}${expInfo}`;
          });

          const termsLine = payment_terms === 'credit'
            ? `Payment Terms: Credit${due_date ? ` (Due: ${due_date})` : ''}`
            : 'Payment Terms: Cash';
          const vatLine = isVatIncluded ? `VAT (15%): ${vatAmount.toFixed(2)} ETB\n` : '';
          const acctLine = supplier.account_number ? `Our Account #: ${supplier.account_number}\n` : '';
          const notesLine = notes ? `\nNotes: ${notes}\n` : '';

          const subject = `Purchase Order ${orderNumber} — Hirbit Collection`;
          const bodyText =
            `Dear ${supplier.company_name},\n\n` +
            `Please find our Purchase Order ${orderNumber} from Hirbit Collection:\n` +
            acctLine +
            `${termsLine}\n\n` +
            `Items:\n${itemLines.join('\n')}\n\n` +
            `Subtotal: ${subtotal.toFixed(2)} ETB\n` +
            vatLine +
            `Total: ${totalCost.toFixed(2)} ETB\n` +
            notesLine +
            `\nBest regards,\nHirbit Collection`;

          const emailRes = this.sendPurchaseOrderEmail(poId, user, {
            to_email: targetEmail,
            subject,
            message: bodyText
          });

          emailStatus = {
            attempted: true,
            sent: true,
            recipient: targetEmail,
            mailto_url: emailRes.mailto_url
          };
        } catch (err: any) {
          emailStatus = {
            attempted: true,
            sent: false,
            recipient: targetEmail,
            error: err?.message || 'Email delivery failed; purchase order was saved.'
          };
        }
      }
    }

    return {
      id: poId,
      orderNumber,
      subtotal,
      vat_amount: vatAmount,
      totalCost,
      paid_amount: paidAmount,
      status: rawStatus,
      email_status: emailStatus,
      message: 'Purchase order saved.'
    };
  }

  public receivePurchaseOrder(poId: string, user: AuthUser, body?: { items?: Array<{ id: string; quantity_received: number }> }) {
    const po = this.repo.getPurchaseOrderById(poId);
    if (!po) {
      throw new NotFoundError('Purchase order not found.');
    }
    if (po.status === 'received') {
      throw new BadRequestError('Purchase order has already been received in full.');
    }
    if (po.status === 'cancelled') {
      throw new BadRequestError('Cancelled purchase orders cannot be received.');
    }

    let finalStatus: 'received' | 'partial' = 'received';

    this.repo.executeTransaction(() => {
      const items = this.repo.getPurchaseOrderItems(poId);
      const overrideMap = new Map<string, number>();
      if (Array.isArray(body?.items)) {
        for (const entry of body.items) {
          overrideMap.set(entry.id, Math.max(0, Number(entry.quantity_received || 0)));
        }
      }

      let allFull = true;

      for (const it of items) {
        const alreadyReceived = Number(it.quantity_received || 0);
        const ordered = Number(it.quantity_ordered || 0);
        const targetTotalReceived = overrideMap.has(it.id)
          ? Math.min(ordered, overrideMap.get(it.id)!)
          : ordered;
        const delta = Math.max(0, targetTotalReceived - alreadyReceived);

        if (targetTotalReceived < ordered) {
          allFull = false;
        }

        if (delta > 0) {
          db.prepare('UPDATE purchase_order_items SET quantity_received = ? WHERE id = ?').run(targetTotalReceived, it.id);

          if (!it.is_custom && it.variant_id) {
            const inv = db.prepare('SELECT quantity FROM inventory WHERE variant_id = ?').get(it.variant_id) as any;
            const prevQty = inv ? Number(inv.quantity || 0) : 0;
            const newQty = prevQty + delta;

            if (inv) {
              db.prepare(`
                UPDATE inventory
                SET quantity = ?,
                    batch_number = COALESCE(?, batch_number),
                    expiry_date = COALESCE(?, expiry_date),
                    updated_at = CURRENT_TIMESTAMP
                WHERE variant_id = ?
              `).run(newQty, it.batch_number || null, it.expiry_date || null, it.variant_id);
            } else {
              db.prepare(`
                INSERT INTO inventory (id, variant_id, quantity, batch_number, expiry_date)
                VALUES (?, ?, ?, ?, ?)
              `).run(generateId('inv'), it.variant_id, newQty, it.batch_number || null, it.expiry_date || null);
            }

            if (Number(it.unit_cost || 0) > 0 || Number(it.selling_price || 0) > 0) {
              db.prepare(`
                UPDATE product_variants
                SET purchase_price = CASE WHEN ? > 0 THEN ? ELSE purchase_price END,
                    cost_price = CASE WHEN ? > 0 THEN ? ELSE cost_price END,
                    selling_price = CASE WHEN ? > 0 THEN ? ELSE selling_price END,
                    expiry_date = COALESCE(?, expiry_date)
                WHERE id = ?
              `).run(
                Number(it.unit_cost || 0),
                Number(it.unit_cost || 0),
                Number(it.unit_cost || 0),
                Number(it.unit_cost || 0),
                Number(it.selling_price || 0),
                Number(it.selling_price || 0),
                it.expiry_date || null,
                it.variant_id
              );
            }

            db.prepare(`
              INSERT INTO inventory_movements (id, variant_id, previous_quantity, quantity_changed, new_quantity, movement_type, reason, reference_id, user_id)
              VALUES (?, ?, ?, ?, ?, 'received', 'Received stock from PO', ?, ?)
            `).run(generateId('mov'), it.variant_id, prevQty, delta, newQty, po.order_number, user.id);
          }
        }
      }

      finalStatus = allFull ? 'received' : 'partial';
      db.prepare(`
        UPDATE purchase_orders
        SET status = ?, received_date = CASE WHEN ? = 'received' THEN NOW() ELSE received_date END
        WHERE id = ?
      `).run(finalStatus, finalStatus, poId);

      auditService.notify(
        'po_received',
        `Goods Received: ${po.order_number}`,
        `Stock from Purchase Order ${po.order_number} has been verified and added to inventory.`,
        '/suppliers'
      );

      auditService.log(user.id, 'RECEIVE_PURCHASE_ORDER', 'PURCHASE_ORDER', poId, {
        orderNumber: po.order_number,
        status: finalStatus
      });
    });

    return {
      status: finalStatus,
      message: finalStatus === 'received'
        ? 'Purchase order received and stock replenished.'
        : 'Partial delivery recorded and inventory updated.'
    };
  }

  public cancelPurchaseOrder(poId: string, user: AuthUser) {
    const po = this.repo.getPurchaseOrderById(poId);
    if (!po) {
      throw new NotFoundError('Purchase order not found.');
    }
    if (po.status === 'received') {
      throw new BadRequestError('Received purchase orders cannot be cancelled.');
    }
    if (po.status === 'cancelled') {
      throw new BadRequestError('Purchase order is already cancelled.');
    }

    this.repo.executeTransaction(() => {
      db.prepare("UPDATE purchase_orders SET status = 'cancelled' WHERE id = ?").run(poId);
      this.repo.recalculateSupplierBalance(po.supplier_id);
      auditService.log(user.id, 'CANCEL_PURCHASE_ORDER', 'PURCHASE_ORDER', poId, { orderNumber: po.order_number });
    });

    return { message: `Purchase order ${po.order_number} cancelled.` };
  }

  public recordPoPayment(poId: string, user: AuthUser, body: { amount: number; notes?: string | null }) {
    const po = this.repo.getPurchaseOrderById(poId);
    if (!po) {
      throw new NotFoundError('Purchase order not found.');
    }
    if (po.status === 'cancelled') {
      throw new BadRequestError('Cannot record payment on a cancelled purchase order.');
    }

    const totalCost = Number(po.total_cost || 0);
    const prevPaid = Number(po.paid_amount || 0);
    const nextPaid = Math.min(totalCost, Math.round((prevPaid + Number(body.amount)) * 100) / 100);

    this.repo.executeTransaction(() => {
      db.prepare('UPDATE purchase_orders SET paid_amount = ? WHERE id = ?').run(nextPaid, poId);
      this.repo.recalculateSupplierBalance(po.supplier_id);
      auditService.log(user.id, 'RECORD_PO_PAYMENT', 'PURCHASE_ORDER', poId, {
        orderNumber: po.order_number,
        amount: body.amount,
        previous_paid: prevPaid,
        new_paid: nextPaid,
        notes: body.notes || null
      });
    });

    return {
      paid_amount: nextPaid,
      remaining: Math.max(0, Math.round((totalCost - nextPaid) * 100) / 100),
      message: `Payment of ${body.amount} ETB recorded for ${po.order_number}.`
    };
  }

  public sendPurchaseOrderEmail(poId: string, user: AuthUser, body: { to_email: string; subject: string; message: string }) {
    const po = this.repo.getPurchaseOrderById(poId);
    if (!po) {
      throw new NotFoundError('Purchase order not found.');
    }

    const updated = this.repo.markPoEmailSent(poId, body.to_email.trim());

    auditService.log(user.id, 'SEND_PO_EMAIL', 'PURCHASE_ORDER', poId, {
      orderNumber: po.order_number,
      to_email: body.to_email.trim(),
      subject: body.subject
    });

    const mailtoUrl = `mailto:${encodeURIComponent(body.to_email.trim())}?subject=${encodeURIComponent(body.subject)}&body=${encodeURIComponent(body.message)}`;

    return {
      success: true,
      order_number: po.order_number,
      email_sent_at: updated?.email_sent_at || new Date().toISOString(),
      email_recipient: body.to_email.trim(),
      mailto_url: mailtoUrl,
      message: `Purchase Order ${po.order_number} email logged for ${body.to_email.trim()}.`
    };
  }

  public getWhatToOrder() {
    return this.repo.getWhatToOrder();
  }

  public getWhoIOwe() {
    return this.repo.getWhoIOwe();
  }

  public createCustomerRequest(user: AuthUser, body: { item_name: string; notes?: string | null }) {
    const id = generateId('creq');
    const created = this.repo.createOrIncrementCustomerRequest(id, body.item_name, body.notes || null, user.id);
    auditService.log(user.id, 'CREATE_CUSTOMER_REQUEST', 'CUSTOMER_REQUEST', (created as any)?.id || id, body);
    return created;
  }

  public resolveCustomerRequest(id: string, status: 'stocked' | 'dismissed', user: AuthUser) {
    const updated = this.repo.resolveCustomerRequest(id, status, user.id);
    if (!updated) {
      throw new NotFoundError('Customer request not found.');
    }
    auditService.log(user.id, status === 'stocked' ? 'STOCK_CUSTOMER_REQUEST' : 'DISMISS_CUSTOMER_REQUEST', 'CUSTOMER_REQUEST', id, { status });
    return updated;
  }

  public quickCreateProduct(
    user: AuthUser,
    body: { name: string; category_id?: string | null; selling_price: number; purchase_price?: number; min_stock_level?: number; sku?: string | null }
  ) {
    const productId = generateId('p');
    const variantId = generateId('v');
    const inventoryId = generateId('inv');
    const slug = `${body.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const sku = (body.sku && body.sku.trim()) || `HC-${Date.now().toString().slice(-5)}-${Math.floor(10 + Math.random() * 90)}`;
    const barcode = `200${Date.now().toString().slice(-9)}${Math.floor(10 + Math.random() * 90)}`;

    this.repo.executeTransaction(() => {
      db.prepare(`
        INSERT INTO products (
          id, name, slug, category_id, purchase_price, cost_price, selling_price, min_stock_level,
          status, is_simple, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?)
      `).run(
        productId,
        body.name.trim(),
        slug,
        body.category_id || null,
        Number(body.purchase_price || 0),
        Number(body.purchase_price || 0),
        Number(body.selling_price || 0),
        Number(body.min_stock_level ?? 5),
        user.id
      );

      db.prepare(`
        INSERT INTO product_variants (
          id, product_id, sku, barcode, size, color, purchase_price, cost_price, selling_price
        ) VALUES (?, ?, ?, ?, 'Standard', 'Default', ?, ?, ?)
      `).run(
        variantId,
        productId,
        sku,
        barcode,
        Number(body.purchase_price || 0),
        Number(body.purchase_price || 0),
        Number(body.selling_price || 0)
      );

      db.prepare(`
        INSERT INTO inventory (id, variant_id, quantity, min_threshold)
        VALUES (?, ?, 0, ?)
      `).run(inventoryId, variantId, Number(body.min_stock_level ?? 5));

      auditService.log(user.id, 'QUICK_CREATE_PRODUCT', 'PRODUCT', productId, {
        name: body.name.trim(),
        sku,
        selling_price: body.selling_price
      });
    });

    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as any;
    const variant = db.prepare('SELECT * FROM product_variants WHERE id = ?').get(variantId) as any;

    return {
      product: {
        ...product,
        variants: [variant]
      },
      variant
    };
  }
}

export const suppliersService = new SuppliersService();
