import { Router, type Request, type Response } from 'express';
import prisma from '../lib/prisma.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { asyncHandler, badRequest, conflict, notFound } from '../lib/errors.js';
import '../types/index.js';

const router = Router();

router.use(authenticate);
router.use(authorize('ADMIN'));

function param(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

function parseBranchName(value: unknown): string {
  if (typeof value !== 'string') throw badRequest('Branch name is required', 'NAME_REQUIRED');
  const name = value.trim();
  if (!name) throw badRequest('Branch name is required', 'NAME_REQUIRED');
  if (name.length > 80) throw badRequest('Branch name must be 80 characters or fewer', 'NAME_TOO_LONG');
  return name;
}

// GET /api/branches — List all branches.
router.get(
  '/',
  asyncHandler(async (_req: Request, res: Response) => {
    const branches = await prisma.branch.findMany({
      include: { _count: { select: { floors: true, users: true, orders: true } } },
      orderBy: { createdAt: 'asc' },
    });
    res.json(branches);
  }),
);

// POST /api/branches — Create a branch.
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const name = parseBranchName(req.body?.name);
    const branch = await prisma.branch.create({ data: { name } });
    res.status(201).json(branch);
  }),
);

// PATCH /api/branches/:id — Update a branch.
router.patch(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const branchId = param(req.params.id);
    const name = parseBranchName(req.body?.name);
    const existing = await prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
    if (!existing) throw notFound('Branch not found', 'BRANCH_NOT_FOUND');

    const branch = await prisma.branch.update({ where: { id: branchId }, data: { name } });
    res.json(branch);
  }),
);

// DELETE /api/branches/:id — Delete a branch (only when no active orders remain).
router.delete(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const branchId = param(req.params.id);
    const existing = await prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
    if (!existing) throw notFound('Branch not found', 'BRANCH_NOT_FOUND');

    const activeOrders = await prisma.order.count({
      where: { branchId, status: { notIn: ['PAID', 'CANCELLED'] } },
    });
    if (activeOrders > 0) {
      throw conflict(`Cannot delete: ${activeOrders} active orders in this branch`, 'BRANCH_HAS_ACTIVE_ORDERS');
    }

    const activeSessions = await prisma.posSession.count({ where: { branchId, isActive: true } });
    if (activeSessions > 0) {
      throw conflict('Cannot delete a branch with an active session', 'BRANCH_HAS_ACTIVE_SESSION');
    }

    await prisma.branch.delete({ where: { id: branchId } });
    res.json({ message: 'Branch deleted' });
  }),
);

export default router;
