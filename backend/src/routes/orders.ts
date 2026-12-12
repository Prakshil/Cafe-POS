import { Router, type Request, type Response } from 'express';
import prisma from '../lib/prisma.js';
import type { OrderStatus } from '../../prisma/generated/prisma/client.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { sessionRequired } from '../middleware/sessionRequired.js';
import { ORDER_STATUS_TRANSITIONS, ITEM_STATUS_TRANSITIONS } from '../lib/constants.js';
import { withUniqueOrderNumber } from '../lib/order-number.js';
import { priceOrderItems } from '../lib/pricing.js';
import { withSerializableRetry } from '../lib/transaction.js';
import sseService from '../services/sse.service.js';
import { asyncHandler, badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import {
  findAccessibleOrder,
  assertBranchAccess,
  getRequestedBranchId,
  branchScope,
} from '../lib/branch-access.js';
import { orderStatusSchema, itemStatusSchema, parseInput } from '../lib/validation.js';
import '../types/index.js';

const router = Router();
router.use(authenticate);

const TERMINAL_STATUSES: OrderStatus[] = ['PAID', 'CANCELLED'];
const POST_PAYMENT_STATUSES: OrderStatus[] = ['PAYMENT_PENDING', 'PAID', 'CANCELLED'];

// Higher = further along the kitchen → service → payment pipeline.
const ORDER_PROGRESS: Record<string, number> = {
  CREATED: -1,
  SENT: 0,
  PENDING: 0,
  COOKING: 1,
  READY: 2,
  SERVED: 3,
};

function param(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

/** Derive an order-level status from its item statuses. */
function deriveOrderStatus(items: Array<{ itemStatus: string }>): 'PENDING' | 'COOKING' | 'READY' | 'SERVED' {
  if (items.length === 0) return 'PENDING';
  const statuses = items.map((item) => item.itemStatus);

  if (statuses.every((status) => status === 'SERVED')) return 'SERVED';
  if (statuses.every((status) => status === 'READY' || status === 'SERVED')) return 'READY';
  if (statuses.some((status) => status === 'COOKING' || status === 'READY' || status === 'SERVED')) {
    return 'COOKING';
  }
  return 'PENDING';
}

function clampLimit(raw: unknown, fallback = 100): number {
  const parsed = parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(200, Math.max(1, parsed));
}

// GET /api/orders — List orders with filters, scoped to the caller's branches.
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const where: Record<string, unknown> = {};

    if (req.query.status) {
      const raw = Array.isArray(req.query.status) ? req.query.status : [req.query.status];
      const statuses = raw
        .flatMap((value) => String(value).split(','))
        .map((value) => value.trim())
        .filter(Boolean);
      if (statuses.length > 0) where.status = { in: statuses };
    }

    for (const key of ['tableId', 'sessionId', 'waiterId'] as const) {
      const value = req.query[key];
      if (typeof value === 'string' && value.trim()) where[key] = value.trim();
    }

    Object.assign(where, branchScope(req, getRequestedBranchId(req) ?? null));

    const orders = await prisma.order.findMany({
      where,
      include: {
        items: true,
        table: { select: { id: true, number: true } },
        waiter: { select: { id: true, name: true, email: true } },
        payment: true,
      },
      orderBy: { createdAt: 'desc' },
      take: clampLimit(req.query.limit),
    });

    res.json(orders);
  }),
);

// GET /api/orders/:id — Get a single order.
router.get(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const base = await findAccessibleOrder(req, param(req.params.id));

    const order = await prisma.order.findUnique({
      where: { id: base.id },
      include: {
        items: { include: { product: { select: { id: true, imageUrl: true } } } },
        table: true,
        waiter: { select: { id: true, name: true, email: true } },
        payment: true,
      },
    });

    res.json(order);
  }),
);

// POST /api/orders — Create an order and send it straight to the kitchen.
router.post(
  '/',
  authorize('WAITER', 'ADMIN'),
  sessionRequired,
  asyncHandler(async (req: Request, res: Response) => {
    const tableId = typeof req.body?.tableId === 'string' ? req.body.tableId.trim() : '';
    if (!tableId) throw badRequest('tableId is required', 'TABLE_REQUIRED');
    if (!Array.isArray(req.body?.items) || req.body.items.length === 0) {
      throw badRequest('At least one order item is required', 'ITEMS_REQUIRED');
    }

    const rawNotes = req.body?.notes;
    let notes: string | null = null;
    if (rawNotes !== undefined && rawNotes !== null && rawNotes !== '') {
      if (typeof rawNotes !== 'string') throw badRequest('notes must be text', 'INVALID_NOTES');
      notes = rawNotes.trim().slice(0, 1000);
    }

    const session = req.activeSession!;

    const table = await prisma.table.findUnique({
      where: { id: tableId },
      include: { floor: { select: { id: true, branchId: true } } },
    });
    if (!table) throw notFound('Table not found', 'TABLE_NOT_FOUND');
    if (!table.isActive) throw badRequest('Table is not active', 'TABLE_INACTIVE');
    if (table.floor.branchId !== session.branchId) {
      throw forbidden('Table does not belong to the selected branch', 'BRANCH_MISMATCH');
    }

    const existingOrder = await prisma.order.findFirst({
      where: { tableId: table.id, status: { notIn: TERMINAL_STATUSES } },
      select: { id: true, orderNumber: true },
    });
    if (existingOrder) {
      throw conflict(
        `Table T${table.number} already has an active order (${existingOrder.orderNumber})`,
        'TABLE_OCCUPIED',
      );
    }

    // Re-price everything server-side; client prices are never trusted.
    const pricing = await priceOrderItems(req.body.items);

    const orderItems = pricing.items.map((item) => ({
      productId: item.productId,
      name: item.name,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      variants: item.variants ?? undefined,
      toppings: item.toppings ?? undefined,
      subtotal: item.subtotal,
      taxPercent: item.taxPercent,
      taxAmount: item.taxAmount,
      itemStatus: 'PENDING' as const,
    }));

    // The occupancy check and the insert must be one serializable unit,
    // otherwise two waiters tapping "create" at the same moment can both pass
    // the check and open two active orders on one table.
    const order = await withUniqueOrderNumber((orderNumber) =>
      withSerializableRetry(async (tx) => {
        const occupied = await tx.order.findFirst({
          where: { tableId: table.id, status: { notIn: TERMINAL_STATUSES } },
          select: { id: true, orderNumber: true },
        });
        if (occupied) {
          throw conflict(
            `Table T${table.number} already has an active order (${occupied.orderNumber})`,
            'TABLE_OCCUPIED',
          );
        }

        return tx.order.create({
          data: {
            orderNumber,
            status: 'PENDING',
            tableId: table.id,
            waiterId: req.user!.userId,
            sessionId: session.id,
            branchId: session.branchId,
            notes,
            items: { create: orderItems as never },
          },
          include: {
            items: true,
            table: { select: { id: true, number: true } },
            waiter: { select: { id: true, name: true } },
          },
        });
      }),
    );

    sseService.broadcast(
      'order:created',
      { order },
      { targetRoles: ['KITCHEN', 'CASHIER', 'ADMIN', 'WAITER'], targetBranchId: order.branchId },
    );

    res.status(201).json(order);
  }),
);

// PATCH /api/orders/:id/status — Advance the order status directly.
router.patch(
  '/:id/status',
  asyncHandler(async (req: Request, res: Response) => {
    const orderId = param(req.params.id);
    const newStatus = parseInput(orderStatusSchema, req.body?.status, 'INVALID_STATUS');

    // Payment states belong to the payment service so a Payment row always
    // exists (with its amount, method and tender). Reject direct writes to them.
    if (newStatus === 'PAYMENT_PENDING' || newStatus === 'PAID') {
      throw conflict('Use the payments API to move an order into a payment state', 'PAYMENT_STATE_MANAGED');
    }

    const order = await findAccessibleOrder(req, orderId);

    const validTransitions = ORDER_STATUS_TRANSITIONS[order.status];
    if (!validTransitions) {
      throw badRequest(`No transitions are allowed from ${order.status}`, 'INVALID_TRANSITION');
    }

    const transition = validTransitions.find((entry) => entry.next === newStatus);
    if (!transition) {
      throw badRequest(
        `Invalid transition: ${order.status} → ${newStatus}`,
        'INVALID_TRANSITION',
        { validTransitions: validTransitions.map((entry) => entry.next) },
      );
    }

    if (!transition.roles.includes(req.user!.role)) {
      throw forbidden(
        `Role ${req.user!.role} cannot perform ${order.status} → ${newStatus}`,
        'FORBIDDEN',
      );
    }

    const updated = await prisma.order.update({
      where: { id: order.id },
      data: { status: newStatus },
      include: {
        items: true,
        table: { select: { id: true, number: true } },
        waiter: { select: { id: true, name: true } },
      },
    });

    sseService.broadcast(
      'order:status_updated',
      { orderId: order.id, status: newStatus, order: updated },
      { targetBranchId: updated.branchId },
    );

    if (newStatus === 'READY') {
      sseService.broadcast(
        'order:ready_to_serve',
        {
          orderId: order.id,
          orderNumber: updated.orderNumber,
          tableNumber: updated.table?.number,
          message: `Order #${updated.orderNumber} for Table ${updated.table?.number} is Ready to Serve`,
        },
        { targetRoles: ['KITCHEN', 'WAITER', 'ADMIN', 'CASHIER'], targetBranchId: updated.branchId },
      );
    }

    res.json(updated);
  }),
);

// PATCH /api/orders/:id/items/status — Advance individual kitchen items.
router.patch(
  '/:id/items/status',
  asyncHandler(async (req: Request, res: Response) => {
    const orderId = param(req.params.id);
    const rawItemIds = req.body?.itemIds;

    if (!Array.isArray(rawItemIds) || rawItemIds.length === 0) {
      throw badRequest('itemIds must be a non-empty array', 'ITEMS_REQUIRED');
    }
    const itemIds = [...new Set(
      rawItemIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).map((id) => id.trim()),
    )];
    if (itemIds.length === 0) throw badRequest('itemIds must contain at least one id', 'ITEMS_REQUIRED');

    const targetStatus = parseInput(itemStatusSchema, req.body?.status, 'INVALID_STATUS');

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, table: { select: { number: true } } },
    });
    if (!order) throw notFound('Order not found', 'ORDER_NOT_FOUND');
    assertBranchAccess(req, order.branchId);

    if (TERMINAL_STATUSES.includes(order.status)) {
      throw conflict(`Order is already ${order.status}`, 'ORDER_CLOSED');
    }

    const requestedItems = order.items.filter((item) => itemIds.includes(item.id));
    if (requestedItems.length === 0) {
      throw badRequest('None of the supplied items belong to this order', 'ITEM_NOT_IN_ORDER');
    }

    // Validate every item transition before writing anything.
    const itemsToUpdate: string[] = [];
    for (const item of requestedItems) {
      if (item.itemStatus === targetStatus) continue; // idempotent no-op

      const allowed = ITEM_STATUS_TRANSITIONS[item.itemStatus]?.find((t) => t.next === targetStatus);
      if (!allowed || !allowed.roles.includes(req.user!.role)) {
        throw conflict(
          `Cannot move item "${item.name}" from ${item.itemStatus} to ${targetStatus}`,
          'INVALID_TRANSITION',
        );
      }
      itemsToUpdate.push(item.id);
    }

    if (itemsToUpdate.length > 0) {
      await prisma.orderItem.updateMany({
        where: { id: { in: itemsToUpdate }, orderId: order.id },
        data: {
          itemStatus: targetStatus,
          ...(targetStatus === 'SERVED' ? { isDone: true } : {}),
        },
      });
    }

    const items = await prisma.orderItem.findMany({
      where: { orderId: order.id },
      select: { itemStatus: true },
    });
    const derived = deriveOrderStatus(items);

    let currentStatus: OrderStatus = order.status;
    const currentRank = ORDER_PROGRESS[currentStatus];
    const derivedRank = ORDER_PROGRESS[derived];

    // Never regress a kitchen/service status (e.g. READY → COOKING) and never
    // touch orders that are already in a payment or terminal state.
    if (
      !POST_PAYMENT_STATUSES.includes(currentStatus) &&
      currentRank !== undefined &&
      derivedRank !== undefined &&
      derivedRank > currentRank
    ) {
      // A prepaid order has already been settled online; once its last item is
      // served there is nothing left to bill, so close it as PAID.
      let nextStatus: OrderStatus = derived;
      if (derived === 'SERVED') {
        const payment = await prisma.payment.findUnique({
          where: { orderId: order.id },
          select: { status: true },
        });
        if (payment?.status === 'PAID') nextStatus = 'PAID';
      }

      const updated = await prisma.order.update({
        where: { id: order.id },
        data: { status: nextStatus },
        include: { items: true, table: { select: { id: true, number: true } } },
      });
      currentStatus = updated.status;

      sseService.broadcast(
        'order:status_updated',
        { orderId: order.id, status: nextStatus, order: updated },
        { targetBranchId: order.branchId },
      );

      if (derived === 'READY') {
        sseService.broadcast(
          'order:ready_to_serve',
          {
            orderId: order.id,
            orderNumber: order.orderNumber,
            tableNumber: order.table?.number,
            message: `Order #${order.orderNumber} for Table ${order.table?.number} is Ready to Serve`,
          },
          { targetRoles: ['WAITER', 'ADMIN', 'CASHIER'], targetBranchId: order.branchId },
        );
      }
    }

    sseService.broadcast(
      'order:items_updated',
      { orderId: order.id, itemIds: itemsToUpdate, status: targetStatus },
      { targetBranchId: order.branchId },
    );

    res.json({ success: true, orderStatus: currentStatus, updatedItems: itemsToUpdate.length });
  }),
);

// PATCH /api/orders/:id/transfer — Move an order to another table.
router.patch(
  '/:id/transfer',
  authorize('WAITER', 'ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const orderId = param(req.params.id);
    const newTableId = typeof req.body?.newTableId === 'string' ? req.body.newTableId.trim() : '';
    if (!newTableId) throw badRequest('newTableId is required', 'TABLE_REQUIRED');

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { table: true },
    });
    if (!order) throw notFound('Order not found', 'ORDER_NOT_FOUND');
    assertBranchAccess(req, order.branchId);

    if (TERMINAL_STATUSES.includes(order.status)) {
      throw conflict('Cannot transfer a completed or cancelled order', 'ORDER_CLOSED');
    }

    const newTable = await prisma.table.findUnique({
      where: { id: newTableId },
      include: { floor: { select: { branchId: true } } },
    });
    if (!newTable) throw notFound('Target table not found', 'TABLE_NOT_FOUND');
    if (!newTable.isActive) throw badRequest('Target table is inactive', 'TABLE_INACTIVE');
    if (newTable.floor.branchId !== order.branchId) {
      throw badRequest('Cannot transfer an order to a table in another branch', 'BRANCH_MISMATCH');
    }

    const result = await prisma.$transaction(async (tx) => {
      const occupied = await tx.order.findFirst({
        where: {
          tableId: newTableId,
          status: { notIn: TERMINAL_STATUSES },
          id: { not: order.id },
        },
        select: { id: true },
      });
      if (occupied) {
        throw conflict(`Table T${newTable.number} is already occupied`, 'TABLE_OCCUPIED');
      }

      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: { tableId: newTableId },
        include: {
          items: true,
          table: { select: { id: true, number: true } },
          waiter: { select: { id: true, name: true } },
        },
      });

      return { updatedOrder, oldTableId: order.tableId, oldTableNumber: order.table.number };
    });

    sseService.broadcast(
      'order:transferred',
      {
        orderId: result.updatedOrder.id,
        oldTableId: result.oldTableId,
        newTableId,
        order: result.updatedOrder,
      },
      { targetBranchId: order.branchId },
    );
    sseService.broadcast(
      'floor:table_updated',
      { tableId: result.oldTableId, isOccupied: false },
      { targetBranchId: order.branchId },
    );
    sseService.broadcast(
      'floor:table_updated',
      { tableId: newTableId, isOccupied: true },
      { targetBranchId: order.branchId },
    );

    res.json(result.updatedOrder);
  }),
);

// DELETE /api/orders/:id — Delete an untouched incoming order.
router.delete(
  '/:id',
  authorize('WAITER', 'ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const orderId = param(req.params.id);

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, payment: { select: { id: true } } },
    });
    if (!order) throw notFound('Order not found', 'ORDER_NOT_FOUND');
    assertBranchAccess(req, order.branchId);

    if (!['CREATED', 'PENDING'].includes(order.status)) {
      throw conflict('Only new orders that have not entered the kitchen can be deleted', 'ORDER_IN_PROGRESS');
    }
    if (order.payment) {
      throw conflict('Cannot delete an order that already has a payment', 'PAYMENT_EXISTS');
    }
    if (order.items.some((item) => item.itemStatus !== 'PENDING')) {
      throw conflict('Cannot delete an order that the kitchen has started', 'ORDER_IN_PROGRESS');
    }

    await prisma.order.delete({ where: { id: order.id } });

    sseService.broadcast(
      'order:status_updated',
      { orderId: order.id, status: 'CANCELLED', deleted: true },
      { targetBranchId: order.branchId },
    );

    res.json({ message: 'Order deleted' });
  }),
);

export default router;
