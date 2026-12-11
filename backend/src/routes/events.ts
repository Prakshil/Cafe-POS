import { Router, Request, Response } from 'express';
import prisma from '../lib/prisma.js';
import { verifyAccessToken } from '../lib/jwt.js';
import sseService from '../services/sse.service.js';
import { asyncHandler, unauthorized } from '../lib/errors.js';

const router = Router();

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) return authHeader.slice(7).trim();

  const tokenParam = req.query.token;
  if (typeof tokenParam === 'string' && tokenParam.trim()) return tokenParam.trim();
  return null;
}

// GET /api/events — SSE endpoint.
// Supports the Authorization header and a `?token=` query param because the
// native EventSource API cannot send custom headers.
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const token = extractToken(req);
    if (!token) throw unauthorized('Authentication required', 'UNAUTHORIZED');

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw unauthorized('Invalid token', 'UNAUTHORIZED');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        role: true,
        status: true,
        branches: { select: { id: true } },
      },
    });

    if (!user || user.status === 'DISABLED') {
      throw unauthorized('User not found or disabled', 'UNAUTHORIZED');
    }

    const branchIds = user.branches.map((branch) => branch.id);
    const clientId = sseService.addClient(payload.userId, user.role, branchIds, res);

    req.on('close', () => {
      sseService.removeClient(clientId);
    });
  }),
);

export default router;
