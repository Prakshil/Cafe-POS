import { Router, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma.js';
import sseService from '../services/sse.service.js';
import { withFallbackProductImages } from '../services/product-image.service.js';
import { withUniqueOrderNumber } from '../lib/order-number.js';
import { priceOrderItems, totalFromItems } from '../lib/pricing.js';
import { withSerializableRetry } from '../lib/transaction.js';
import { withRetry } from '../lib/retry.js';
import { demoPaymentsEnabled } from '../services/payment.service.js';
import { getPaymentConfig } from '../services/payment-config.service.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { asyncHandler, badRequest, conflict, notFound, unauthorized } from '../lib/errors.js';
import type { OrderStatus } from '../../prisma/generated/prisma/client.js';

const router = Router();

// Public, unauthenticated endpoints — throttle per client IP so a single
// device cannot hammer order creation or poll the tracking endpoint.
const bootstrapLimiter = rateLimit({ windowMs: 60_000, max: 60, keyPrefix: 'self-order:bootstrap' });
const createLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  keyPrefix: 'self-order:create',
  message: 'Too many orders from this device. Please wait a moment and try again.',
});
const statusLimiter = rateLimit({ windowMs: 60_000, max: 120, keyPrefix: 'self-order:status' });
const intentLimiter = rateLimit({ windowMs: 60_000, max: 30, keyPrefix: 'self-order:intent' });
const payLimiter = rateLimit({ windowMs: 60_000, max: 20, keyPrefix: 'self-order:pay' });
const failureLimiter = rateLimit({ windowMs: 60_000, max: 10, keyPrefix: 'self-order:failure' });

const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  'CREATED',
  'SENT',
  'PENDING',
  'COOKING',
  'READY',
  'SERVED',
  'PAYMENT_PENDING',
];
const TRACK_SECRET =
  process.env.SELF_ORDER_TRACK_SECRET || process.env.JWT_ACCESS_SECRET || 'dev-self-order-secret';
const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000;
const PAY_MODES = ['PAY_AT_COUNTER', 'PREPAID_UPI'] as const;
type PayMode = (typeof PAY_MODES)[number];

interface CustomerMeta {
  source?: string;
  customerName?: string;
  customerPhone?: string;
  payMode?: PayMode;
  customerNotes?: string | null;
  createdAt?: string;
}

const idempotencyCache = new Map<
  string,
  { orderId: string; trackingToken: string; expiresAt: number }
>();

function cleanupIdempotencyCache() {
  const now = Date.now();
  for (const [key, value] of idempotencyCache.entries()) {
    if (value.expiresAt <= now) idempotencyCache.delete(key);
  }
}

function param(value: string | string[] | undefined): string | undefined {
  if (value === undefined) return undefined;
  return Array.isArray(value) ? value[0] : value;
}

function signTrackingToken(orderId: string, phone: string) {
  return jwt.sign({ orderId, phone }, TRACK_SECRET, { expiresIn: '4h' });
}

function verifyTrackingToken(token: string) {
  return jwt.verify(token, TRACK_SECRET) as { orderId: string; phone: string };
}

function parseCustomerMeta(notes: string | null): CustomerMeta {
  if (!notes) return {};
  try {
    const parsed = JSON.parse(notes);
    return parsed && typeof parsed === 'object' ? (parsed as CustomerMeta) : {};
  } catch {
    return {};
  }
}

function mapCustomerStatus(status: string) {
  if (['CREATED', 'SENT', 'PENDING'].includes(status)) return 'TO_COOK';
  if (status === 'COOKING') return 'PREPARING';
  if (['READY', 'SERVED', 'PAYMENT_PENDING', 'PAID'].includes(status)) return 'COMPLETED';
  return 'TO_COOK';
}

function estimateMinutes(status: string) {
  if (['CREATED', 'SENT', 'PENDING'].includes(status)) return 18;
  if (status === 'COOKING') return 8;
  if (['READY', 'SERVED', 'PAYMENT_PENDING', 'PAID'].includes(status)) return 0;
  return 15;
}

function normalizePhone(raw: unknown): string {
  if (typeof raw !== 'string') throw badRequest('Phone number is required', 'PHONE_REQUIRED');
  const phone = raw.trim();
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 15) {
    throw badRequest('Enter a valid phone number', 'INVALID_PHONE');
  }
  return phone.slice(0, 24);
}

function normalizeName(raw: unknown): string {
  if (typeof raw !== 'string') throw badRequest('Name is required', 'NAME_REQUIRED');
  const name = raw.trim();
  if (!name) throw badRequest('Name is required', 'NAME_REQUIRED');
  return name.slice(0, 80);
}

/** Load a table and the active session for the branch it belongs to. */
async function resolveTableSession(tableId: string) {
  const table = await prisma.table.findUnique({
    where: { id: tableId },
    include: { floor: { select: { id: true, name: true, branchId: true } } },
  });

  if (!table || !table.isActive) {
    throw notFound('Table not found or inactive', 'TABLE_NOT_FOUND');
  }

  const session = await prisma.posSession.findFirst({
    where: { isActive: true, branchId: table.floor.branchId },
    orderBy: { openedAt: 'desc' },
    select: { id: true, openedAt: true, isActive: true, branchId: true, openedById: true },
  });

  if (!session) throw conflict('No active POS session for this table', 'SESSION_EXPIRED');

  return { table, session };
}

async function findBranchWaiterId(branchId: string, fallbackUserId: string): Promise<string> {
  const waiter = await prisma.user.findFirst({
    where: {
      status: 'ACTIVE',
      role: { in: ['WAITER', 'ADMIN'] },
      branches: { some: { id: branchId } },
    },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  return waiter?.id ?? fallbackUserId;
}

function buildUpiString(upiId: string, upiName: string, total: number, orderNumber: string) {
  return `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
    upiName,
  )}&am=${total}&cu=INR&tn=${encodeURIComponent(`Order-${orderNumber}`)}`;
}

/** Verify the tracking token in the query string and load the matching order. */
async function authorizeTrackedOrder(req: Request, orderId: string) {
  const token =
    typeof req.query.token === 'string'
      ? req.query.token
      : typeof req.body?.token === 'string'
        ? req.body.token
        : undefined;
  if (!token) throw unauthorized('Tracking token is required', 'TOKEN_REQUIRED');

  let payload: { orderId: string; phone: string };
  try {
    payload = verifyTrackingToken(token);
  } catch {
    throw unauthorized('Invalid or expired tracking token', 'INVALID_TOKEN');
  }

  if (payload.orderId !== orderId) {
    throw unauthorized('Tracking token does not match order', 'TOKEN_MISMATCH');
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: true,
      table: { select: { id: true, number: true } },
      payment: true,
    },
  });
  if (!order) throw notFound('Order not found', 'ORDER_NOT_FOUND');
  return order;
}

// GET /api/self-order/bootstrap
router.get(
  '/bootstrap',
  bootstrapLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const tableId = typeof req.query.tableId === 'string' ? req.query.tableId : undefined;

    const payload = await withRetry(
      async () => {
        let session: Awaited<ReturnType<typeof resolveTableSession>>['session'];
        let requestedTable: (Awaited<ReturnType<typeof resolveTableSession>>['table'] & {
          occupied: boolean;
        }) | null = null;

        if (tableId) {
          const resolved = await resolveTableSession(tableId);
          session = resolved.session;

          const occupied = await prisma.order.count({
            where: { tableId: resolved.table.id, status: { in: ACTIVE_ORDER_STATUSES } },
          });
          requestedTable = { ...resolved.table, occupied: occupied > 0 };
        } else {
          const firstSession = await prisma.posSession.findFirst({
            where: { isActive: true },
            orderBy: { openedAt: 'desc' },
            select: { id: true, openedAt: true, isActive: true, branchId: true, openedById: true },
          });
          if (!firstSession) {
            throw conflict('No active POS session', 'SESSION_EXPIRED');
          }
          session = firstSession;
        }

        const [categories, products, paymentConfig, tables] = await Promise.all([
          prisma.category.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
          prisma.product.findMany({
            where: { isActive: true },
            orderBy: { name: 'asc' },
            select: {
              id: true,
              name: true,
              price: true,
              description: true,
              imageUrl: true,
              categoryId: true,
            },
          }),
          getPaymentConfig(),
          prisma.table.findMany({
            where: { isActive: true, floor: { branchId: session.branchId } },
            include: {
              floor: { select: { id: true, name: true } },
              orders: {
                where: { status: { in: ACTIVE_ORDER_STATUSES } },
                select: { id: true },
              },
            },
            orderBy: [{ floorId: 'asc' }, { number: 'asc' }],
          }),
        ]);

        const availableTables = tables
          .filter((t) => t.orders.length === 0)
          .map((t) => ({
            id: t.id,
            number: t.number,
            seats: t.seats,
            floorName: t.floor.name,
          }));

        const enrichedProducts = await withFallbackProductImages(products);

        return {
          session: { id: session.id, openedAt: session.openedAt, branchId: session.branchId },
          categories,
          products: enrichedProducts,
          paymentConfig: paymentConfig || {
            cashEnabled: true,
            cardEnabled: true,
            upiEnabled: false,
            upiId: null,
            upiName: null,
          },
          demoPaymentsEnabled: demoPaymentsEnabled(),
          requestedTable: requestedTable
            ? {
                id: requestedTable.id,
                number: requestedTable.number,
                seats: requestedTable.seats,
                floorName: requestedTable.floor.name,
                occupied: requestedTable.occupied,
              }
            : null,
          availableTables,
        };
      },
      { attempts: 3, delayMs: 150 },
    );

    res.json(payload);
  }),
);

// POST /api/self-order/orders — Place a self-order from a table.
router.post(
  '/orders',
  createLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    cleanupIdempotencyCache();

    const name = normalizeName(req.body?.name);
    const phone = normalizePhone(req.body?.phone);
    const tableId = typeof req.body?.tableId === 'string' ? req.body.tableId.trim() : '';
    if (!tableId) throw badRequest('tableId is required', 'TABLE_REQUIRED');
    if (!Array.isArray(req.body?.items) || req.body.items.length === 0) {
      throw badRequest('At least one item is required', 'ITEMS_REQUIRED');
    }

    const payMode: PayMode = PAY_MODES.includes(req.body?.paymentOption)
      ? (req.body.paymentOption as PayMode)
      : 'PAY_AT_COUNTER';

    const rawNotes = req.body?.notes;
    const customerNotes =
      typeof rawNotes === 'string' && rawNotes.trim() ? rawNotes.trim().slice(0, 500) : null;

    const idempotencyKey = req.header('x-idempotency-key');
    if (idempotencyKey && idempotencyCache.has(idempotencyKey)) {
      const cached = idempotencyCache.get(idempotencyKey)!;
      const existing = await prisma.order.findUnique({ where: { id: cached.orderId } });
      if (existing) {
        res.status(200).json({
          orderId: existing.id,
          orderNumber: existing.orderNumber,
          trackingToken: cached.trackingToken,
          estimatedMinutes: estimateMinutes(existing.status),
          reused: true,
        });
        return;
      }
    }

    const { table, session } = await resolveTableSession(tableId);
    const waiterId = await findBranchWaiterId(table.floor.branchId, session.openedById);

    const pricing = await priceOrderItems(req.body.items);

    const config = await getPaymentConfig();
    if (payMode === 'PREPAID_UPI' && !demoPaymentsEnabled() && (!config?.upiEnabled || !config.upiId)) {
      throw badRequest('Online UPI payment is not available. Please pay at the counter.', 'UPI_DISABLED');
    }

    const customerMeta: CustomerMeta = {
      source: 'SELF_ORDER',
      customerName: name,
      customerPhone: phone,
      payMode,
      customerNotes,
      createdAt: new Date().toISOString(),
    };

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

    const created = await withUniqueOrderNumber((orderNumber) =>
      withSerializableRetry(async (tx) => {
        const occupied = await tx.order.count({
          where: { tableId: table.id, status: { in: ACTIVE_ORDER_STATUSES } },
        });
        if (occupied > 0) {
          throw conflict('Table is already occupied', 'TABLE_OCCUPIED');
        }

        const order = await tx.order.create({
          data: {
            orderNumber,
            status: 'PENDING',
            tableId: table.id,
            waiterId,
            sessionId: session.id,
            branchId: table.floor.branchId,
            notes: JSON.stringify(customerMeta),
            items: { create: orderItems as never },
          },
          include: {
            items: true,
            table: { select: { id: true, number: true } },
          },
        });

        // Only prepaid orders get a payment intent up front. Pay-at-counter
        // orders are billed later by a cashier.
        if (payMode === 'PREPAID_UPI') {
          const realUpiId = config?.upiId?.trim();
          const upiName = config?.upiName?.trim() || 'Cafe POS';
          const upiQrData = realUpiId
            ? buildUpiString(realUpiId, upiName, pricing.total, order.orderNumber)
            : `DEMO_UPI_PAYMENT|order=${order.orderNumber}|amount=${pricing.total}`;
          await tx.payment.create({
            data: {
              orderId: order.id,
              method: 'UPI',
              status: 'PENDING',
              amount: pricing.total,
              taxTotal: pricing.taxTotal,
              upiQrData,
            },
          });
        }

        return order;
      }),
    );

    sseService.broadcast(
      'order:created',
      { order: created },
      { targetRoles: ['KITCHEN', 'CASHIER', 'ADMIN', 'WAITER'], targetBranchId: created.branchId },
    );

    const trackingToken = signTrackingToken(created.id, phone);
    if (idempotencyKey) {
      idempotencyCache.set(idempotencyKey, {
        orderId: created.id,
        trackingToken,
        expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
      });
    }

    res.status(201).json({
      orderId: created.id,
      orderNumber: created.orderNumber,
      table: created.table,
      status: created.status,
      totalAmount: pricing.total,
      paymentOption: payMode,
      trackingToken,
      estimatedMinutes: estimateMinutes(created.status),
    });
  }),
);

// GET /api/self-order/orders/:orderId/status
router.get(
  '/orders/:orderId/status',
  statusLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const orderId = param(req.params.orderId);
    if (!orderId) throw badRequest('Order id required', 'ORDER_REQUIRED');

    const order = await authorizeTrackedOrder(req, orderId);

    res.json({
      orderId: order.id,
      orderNumber: order.orderNumber,
      table: order.table,
      status: order.status,
      customerStatus: mapCustomerStatus(order.status),
      estimatedMinutes: estimateMinutes(order.status),
      payment: order.payment
        ? { status: order.payment.status, method: order.payment.method }
        : null,
      items: order.items.map((item) => ({
        id: item.id,
        itemStatus: item.itemStatus,
        quantity: item.quantity,
        name: item.name,
      })),
    });
  }),
);

// GET /api/self-order/orders/:orderId/payment-intent
router.get(
  '/orders/:orderId/payment-intent',
  intentLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const orderId = param(req.params.orderId);
    if (!orderId) throw badRequest('Order id required', 'ORDER_REQUIRED');

    const order = await authorizeTrackedOrder(req, orderId);
    const meta = parseCustomerMeta(order.notes);

    if (meta.payMode !== 'PREPAID_UPI') {
      throw conflict('This order is paid at the counter', 'PAY_AT_COUNTER');
    }

    const { total, taxTotal } = totalFromItems(order.items);
    let payment = order.payment;

    if (!payment) {
      const config = await getPaymentConfig();
      if (!demoPaymentsEnabled() && (!config?.upiEnabled || !config.upiId)) {
        throw badRequest('Online UPI payment is not available. Please pay at the counter.', 'UPI_DISABLED');
      }
      payment = await prisma.payment.create({
        data: {
          orderId: order.id,
          method: 'UPI',
          status: 'PENDING',
          amount: total,
          taxTotal,
          upiQrData: config?.upiId
            ? buildUpiString(
                config.upiId,
                config.upiName ?? 'Cafe POS',
                total,
                order.orderNumber,
              )
            : `DEMO_UPI_PAYMENT|order=${order.orderNumber}|amount=${total}`,
        },
      });
    }

    res.json({
      orderId: order.id,
      orderNumber: order.orderNumber,
      table: order.table,
      totalAmount: payment.amount,
      paymentStatus: payment.status,
      isPaid: payment.status === 'PAID',
      paymentMethod: payment.method,
      paymentLabel: 'Online Payment',
      demoMode: demoPaymentsEnabled(),
    });
  }),
);

// POST /api/self-order/orders/:orderId/pay — Demo/sandbox online payment.
router.post(
  '/orders/:orderId/pay',
  payLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    if (!demoPaymentsEnabled()) {
      throw conflict(
        'Online payment is not enabled. Please pay at the counter.',
        'ONLINE_PAYMENT_DISABLED',
      );
    }

    const orderId = param(req.params.orderId);
    if (!orderId) throw badRequest('Order id required', 'ORDER_REQUIRED');

    const order = await authorizeTrackedOrder(req, orderId);
    const meta = parseCustomerMeta(order.notes);
    if (meta.payMode !== 'PREPAID_UPI') {
      throw conflict('This order is paid at the counter', 'PAY_AT_COUNTER');
    }

    const { total, taxTotal } = totalFromItems(order.items);
    let payment = order.payment;

    if (!payment) {
      payment = await prisma.payment.create({
        data: {
          orderId: order.id,
          method: 'UPI',
          status: 'PENDING',
          amount: total,
          taxTotal,
          upiQrData: 'DUMMY_ONLINE_PAYMENT',
        },
      });
    }

    if (payment.status !== 'PAID') {
      payment = await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'PAID',
          upiQrData: `DUMMY_ONLINE_PAYMENT|name=${String(req.body?.payerName ?? '').slice(
            0,
            80,
          )}|upi=${String(req.body?.upiId ?? '').slice(0, 80)}`,
        },
      });
      // Note: the order's fulfilment status is intentionally left untouched so
      // a prepaid order still flows through the kitchen. `payment.status` is the
      // source of truth for money; the order becomes PAID once served.
    }

    const message = `Online Payment Received for Order #${order.orderNumber} (Table ${order.table?.number})`;
    sseService.broadcast(
      'payment:confirmed',
      {
        paymentId: payment.id,
        orderId,
        orderNumber: order.orderNumber,
        tableNumber: order.table?.number,
        method: 'UPI',
        amount: payment.amount,
        source: 'ONLINE_SELF_ORDER',
        message,
      },
      { targetRoles: ['CASHIER', 'WAITER', 'KITCHEN', 'ADMIN'], targetBranchId: order.branchId },
    );

    res.json({
      success: true,
      orderId,
      orderNumber: order.orderNumber,
      table: order.table,
      totalAmount: payment.amount,
      paymentStatus: payment.status,
      isPaid: payment.status === 'PAID',
      message,
    });
  }),
);

// POST /api/self-order/orders/:orderId/payment-failure
router.post(
  '/orders/:orderId/payment-failure',
  failureLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const orderId = param(req.params.orderId);
    if (!orderId) throw badRequest('Order id required', 'ORDER_REQUIRED');

    const order = await authorizeTrackedOrder(req, orderId);

    if (!order.payment) {
      throw notFound('No payment found for this order', 'PAYMENT_NOT_FOUND');
    }
    if (order.payment.status !== 'PAID') {
      await prisma.payment.update({
        where: { id: order.payment.id },
        data: { status: 'FAILED' },
      });
      // Do not cancel the order: the customer can retry the payment or settle
      // at the counter. Cancelling from the payment sheet is destructive.
      sseService.broadcast(
        'payment:failed',
        { orderId, paymentId: order.payment.id, method: order.payment.method },
        { targetBranchId: order.branchId },
      );
    }

    res.json({ success: true });
  }),
);

export default router;


