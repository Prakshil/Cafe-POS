import { Router, type Request, type Response } from 'express';
import prisma from '../lib/prisma.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import paymentService from '../services/payment.service.js';
import { asyncHandler, badRequest } from '../lib/errors.js';
import {
  assertBranchAccess,
  branchScope,
  findAccessibleOrder,
  getRequestedBranchId,
} from '../lib/branch-access.js';
import { paymentMethodSchema, parseInput } from '../lib/validation.js';
import '../types/index.js';

const router = Router();

function param(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

// Razorpay calls this without our JWT — must be registered before authenticate.
router.post(
  '/webhook/razorpay',
  asyncHandler(async (req: Request, res: Response) => {
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    await paymentService.handleRazorpayWebhook(
      req.body,
      req.headers['x-razorpay-signature'] as string | undefined,
      rawBody,
    );
    res.json({ status: 'ok' });
  }),
);

router.use(authenticate);

// POST /api/payments — Initiate a payment for a served order.
router.post(
  '/',
  authorize('WAITER', 'ADMIN', 'CASHIER'),
  asyncHandler(async (req: Request, res: Response) => {
    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
    if (!orderId) throw badRequest('orderId is required', 'ORDER_REQUIRED');

    const method = parseInput(paymentMethodSchema, req.body?.method, 'INVALID_METHOD');
    const order = await findAccessibleOrder(req, orderId);
    const branchId = order.branchId;

    const result =
      method === 'UPI'
        ? await paymentService.initiateUPI(orderId, req.user!.userId, { branchId })
        : await paymentService.initiateCashOrCard(orderId, method, req.user!.userId, { branchId });

    res.status(201).json(result);
  }),
);

// GET /api/payments/pending — Pending payments, scoped to the caller's branches.
router.get(
  '/pending',
  authorize('CASHIER', 'ADMIN', 'WAITER'),
  asyncHandler(async (req: Request, res: Response) => {
    const orderScope = branchScope(req, getRequestedBranchId(req) ?? null);

    const payments = await prisma.payment.findMany({
      where: { status: 'PENDING', order: orderScope },
      include: {
        order: {
          include: {
            items: true,
            table: { select: { number: true } },
            waiter: { select: { name: true } },
            branch: { select: { id: true, name: true } },
          },
        },
        confirmedBy: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    res.json(payments);
  }),
);

// PATCH /api/payments/:id/confirm — Confirm a pending payment.
router.patch(
  '/:id/confirm',
  authorize('CASHIER', 'ADMIN', 'WAITER'),
  asyncHandler(async (req: Request, res: Response) => {
    const paymentId = param(req.params.id);
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, order: { select: { branchId: true } } },
    });

    if (payment) {
      const requested = getRequestedBranchId(req);
      if (requested) assertBranchAccess(req, payment.order.branchId);
    }

    const result = await paymentService.confirmPayment(
      paymentId,
      req.user!.userId,
      req.body?.amountTendered,
      req.user!.role,
      { branchId: payment?.order.branchId },
    );
    res.json(result);
  }),
);

// GET /api/payments/history — Paid payment history, scoped to branches.
router.get(
  '/history',
  authorize('CASHIER', 'ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const orderScope = branchScope(req, getRequestedBranchId(req) ?? null);

    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit ?? '50'), 10) || 50));
    const method = req.query.method ? parseInput(paymentMethodSchema, req.query.method, 'INVALID_METHOD') : undefined;

    const where = {
      status: 'PAID' as const,
      order: orderScope,
      ...(method ? { method } : {}),
    };

    const [payments, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        include: {
          order: {
            include: {
              table: { select: { number: true } },
              waiter: { select: { name: true } },
              branch: { select: { id: true, name: true } },
            },
          },
          confirmedBy: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.payment.count({ where }),
    ]);

    res.json({
      payments,
      pagination: { total, page, totalPages: Math.ceil(total / limit) },
    });
  }),
);

export default router;
