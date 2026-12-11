import { Router, type Request, type Response } from 'express';
import prisma from '../lib/prisma.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import sessionService from '../services/session.service.js';
import { asyncHandler, badRequest, notFound } from '../lib/errors.js';
import { getRequestedBranchId, assertBranchAccess, assertBranchExists, branchScope } from '../lib/branch-access.js';
import '../types/index.js';

const router = Router();

// GET /api/session/active — Active session for the caller's branch.
router.get(
  '/active',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const explicit = getRequestedBranchId(req);
    if (explicit) assertBranchAccess(req, explicit);

    const user = req.user!;
    const branchId = explicit || (user.role !== 'ADMIN' ? user.branchIds[0] : undefined);

    if (!branchId) {
      res.json(null);
      return;
    }

    const session = await prisma.posSession.findFirst({
      where: { isActive: true, branchId },
      include: {
        openedBy: { select: { id: true, name: true, email: true } },
        branch: { select: { id: true, name: true } },
      },
    });

    res.json(session);
  }),
);

// GET /api/session/history — Session history (admin only), optional branch filter.
router.get(
  '/history',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const where = branchScope(req, getRequestedBranchId(req) ?? null);

    const sessions = await prisma.posSession.findMany({
      where,
      include: {
        openedBy: { select: { id: true, name: true, email: true } },
        branch: { select: { id: true, name: true } },
        _count: { select: { orders: true } },
      },
      orderBy: { openedAt: 'desc' },
      take: 50,
    });

    res.json(sessions);
  }),
);

// POST /api/session/open — Open a session for a branch (admin only).
router.post(
  '/open',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const rawBranchId = req.body?.branchId;
    if (typeof rawBranchId !== 'string' || !rawBranchId.trim()) {
      throw badRequest('branchId is required', 'BRANCH_REQUIRED');
    }
    const branchId = rawBranchId.trim();

    assertBranchAccess(req, branchId);
    await assertBranchExists(branchId);

    const session = await sessionService.openSession(req.user!.userId, branchId);
    res.status(201).json(session);
  }),
);

// POST /api/session/close — Close the active session for a branch (admin only).
router.post(
  '/close',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const branchId = getRequestedBranchId(req) ?? req.body?.branchId;
    if (!branchId || typeof branchId !== 'string') {
      throw badRequest('branchId is required', 'BRANCH_REQUIRED');
    }

    assertBranchAccess(req, branchId);
    await assertBranchExists(branchId);

    const activeSession = await prisma.posSession.findFirst({
      where: { isActive: true, branchId },
      orderBy: { openedAt: 'desc' },
    });

    if (!activeSession) {
      throw notFound('No active session for this branch', 'SESSION_NOT_FOUND');
    }

    const result = await sessionService.closeSession(activeSession.id);
    res.json(result);
  }),
);

export default router;
