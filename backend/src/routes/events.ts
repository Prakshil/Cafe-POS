import { Router, Request, Response } from 'express';
import prisma from '../lib/prisma.js';
import { authenticate } from '../middleware/authenticate.js';
import { signSseTicket, verifyAccessToken, verifySseTicket } from '../lib/jwt.js';
import sseService from '../services/sse.service.js';
import { asyncHandler, unauthorized } from '../lib/errors.js';
import '../types/index.js';

const router = Router();

// POST /api/events/ticket — mint a short-lived ticket for the SSE URL.
// EventSource cannot send headers, so the browser fetches a 60s ticket with a
// normal authenticated request and puts only that ticket in the stream URL.
router.post(
  '/ticket',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ ticket: signSseTicket(req.user!.userId), expiresIn: 60 });
  }),
);

/** Resolve a userId from either a Bearer access token or an SSE ticket. */
function resolveUserId(req: Request): string {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    try {
      return verifyAccessToken(token).userId;
    } catch {
      throw unauthorized('Invalid token', 'UNAUTHORIZED');
    }
  }

  const ticket = req.query.ticket;
  if (typeof ticket === 'string' && ticket.trim()) {
    try {
      return verifySseTicket(ticket.trim()).userId;
    } catch {
      throw unauthorized('Invalid or expired event ticket', 'UNAUTHORIZED');
    }
  }

  throw unauthorized('Authentication required', 'UNAUTHORIZED');
}

// GET /api/events — SSE stream.
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = resolveUserId(req);

    const user = await prisma.user.findUnique({
      where: { id: userId },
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
    const clientId = sseService.addClient(userId, user.role, branchIds, res);

    req.on('close', () => {
      sseService.removeClient(clientId);
    });
  }),
);

export default router;
