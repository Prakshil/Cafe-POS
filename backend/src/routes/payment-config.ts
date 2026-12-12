import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { asyncHandler, badRequest } from '../lib/errors.js';
import { parseInput } from '../lib/validation.js';
import { getOrCreatePaymentConfig, invalidatePaymentConfigCache } from '../services/payment-config.service.js';
import '../types/index.js';

const router = Router();

const paymentConfigSchema = z
  .object({
    cashEnabled: z.boolean().optional(),
    cardEnabled: z.boolean().optional(),
    upiEnabled: z.boolean().optional(),
    upiId: z.string().trim().max(120).nullable().optional(),
    upiName: z.string().trim().max(120).nullable().optional(),
  })
  .strict();

// GET /api/payment-config — Any authenticated user may read the methods offered.
router.get(
  '/',
  authenticate,
  asyncHandler(async (_req: Request, res: Response) => {
    res.json(await getOrCreatePaymentConfig());
  }),
);

// PATCH /api/payment-config — Admin-only. Enabling UPI requires a UPI id.
router.patch(
  '/',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const input = parseInput(paymentConfigSchema, req.body, 'INVALID_PAYMENT_CONFIG');
    const current = await getOrCreatePaymentConfig();

    const finalCash = input.cashEnabled ?? current.cashEnabled;
    const finalCard = input.cardEnabled ?? current.cardEnabled;
    const finalUpi = input.upiEnabled ?? current.upiEnabled;

    if (!finalCash && !finalCard && !finalUpi) {
      throw badRequest('At least one payment method must be enabled', 'NO_METHOD_ENABLED');
    }

    const nextUpiId = input.upiId !== undefined ? input.upiId : current.upiId;
    if (finalUpi && !nextUpiId) {
      throw badRequest('A UPI ID is required when enabling UPI payments', 'UPI_ID_REQUIRED');
    }

    const config = await prisma.paymentConfig.update({
      where: { id: 'singleton' },
      data: {
        ...(input.cashEnabled !== undefined && { cashEnabled: input.cashEnabled }),
        ...(input.cardEnabled !== undefined && { cardEnabled: input.cardEnabled }),
        ...(input.upiEnabled !== undefined && { upiEnabled: input.upiEnabled }),
        ...(input.upiId !== undefined && { upiId: input.upiId }),
        ...(input.upiName !== undefined && { upiName: input.upiName }),
      },
    });

    // The write bypasses the cache, so drop it explicitly.
    invalidatePaymentConfigCache();

    res.json(config);
  }),
);

export default router;
