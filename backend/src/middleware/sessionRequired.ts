import type { Request, Response, NextFunction } from 'express';
import prisma from '../lib/prisma.js';
import { resolveBranchId } from '../lib/branch-access.js';
import { AppError } from '../lib/errors.js';
import '../types/index.js';

/**
 * Requires an open POS session for the branch the caller is operating on.
 * Resolves the branch through branch-access so membership is enforced before
 * we ever look at session rows.
 */
export async function sessionRequired(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const branchId = resolveBranchId(req, { required: true });
    if (!branchId) {
      throw new AppError(400, 'A branch must be selected', 'BRANCH_REQUIRED');
    }

    const activeSession = await prisma.posSession.findFirst({
      where: { isActive: true, branchId },
      orderBy: { openedAt: 'desc' },
    });

    if (!activeSession) {
      throw new AppError(403, 'No active session for this branch', 'SESSION_REQUIRED');
    }

    req.activeSession = {
      id: activeSession.id,
      openedAt: activeSession.openedAt,
      isActive: activeSession.isActive,
      branchId: activeSession.branchId,
      openedById: activeSession.openedById,
    };

    next();
  } catch (error) {
    next(error);
  }
}
