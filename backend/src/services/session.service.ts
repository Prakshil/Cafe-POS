import prisma from '../lib/prisma.js';
import sseService from './sse.service.js';
import { conflict, notFound } from '../lib/errors.js';
import { withSerializableRetry } from '../lib/transaction.js';

const MAX_SESSION_RETRIES = 5;

class SessionService {
  private closeMonitorIntervals: Map<string, NodeJS.Timeout> = new Map();

  /**
   * Open exactly one active session per branch.
   *
   * A plain "check then create" races two concurrent boots into two active
   * sessions. A serializable transaction turns the race into a retryable
   * serialization failure; the loser retries, sees the winner's session and
   * returns 409 instead of creating a duplicate.
   */
  async openSession(userId: string, branchId: string) {
    const branchExists = await prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
    if (!branchExists) throw notFound('Branch not found', 'BRANCH_NOT_FOUND');

    const session = await withSerializableRetry(
      async (tx) => {
        const existing = await tx.posSession.findFirst({
          where: { isActive: true, branchId },
          select: { id: true },
        });
        if (existing) {
          throw conflict('A session is already active for this branch', 'SESSION_ALREADY_ACTIVE');
        }

        return tx.posSession.create({
          data: { openedById: userId, branchId, isActive: true },
          include: {
            openedBy: { select: { id: true, name: true, email: true } },
            branch: { select: { id: true, name: true } },
          },
        });
      },
      { retries: MAX_SESSION_RETRIES },
    );

    sseService.broadcast(
      'session:opened',
      {
        session: {
          id: session.id,
          openedAt: session.openedAt,
          openedBy: session.openedBy,
          branchId: session.branchId,
          branch: session.branch,
        },
      },
      { targetBranchId: session.branchId },
    );

    return session;
  }

  async closeSession(sessionId: string) {
    const session = await prisma.posSession.update({
      where: { id: sessionId },
      data: { isActive: false },
    });

    const openOrders = await prisma.order.count({
      where: { sessionId, status: { notIn: ['PAID', 'CANCELLED'] } },
    });

    sseService.broadcast(
      'session:closing',
      {
        sessionId,
        branchId: session.branchId,
        openOrderCount: openOrders,
        message:
          openOrders > 0
            ? `Session closing. ${openOrders} order(s) still pending.`
            : 'Session closing. No pending orders.',
      },
      { targetBranchId: session.branchId },
    );

    if (openOrders === 0) {
      await this.finalizeClose(sessionId);
    } else {
      this.startCloseMonitor(sessionId);
    }

    return { sessionId, branchId: session.branchId, openOrderCount: openOrders };
  }

  private startCloseMonitor(sessionId: string) {
    const existingInterval = this.closeMonitorIntervals.get(sessionId);
    if (existingInterval) clearInterval(existingInterval);

    const interval = setInterval(async () => {
      try {
        const openOrders = await prisma.order.count({
          where: { sessionId, status: { notIn: ['PAID', 'CANCELLED'] } },
        });

        if (openOrders === 0) {
          const iv = this.closeMonitorIntervals.get(sessionId);
          if (iv) clearInterval(iv);
          this.closeMonitorIntervals.delete(sessionId);
          await this.finalizeClose(sessionId);
        }
      } catch (error) {
        console.error('Session close monitor error:', error);
      }
    }, 5000);

    this.closeMonitorIntervals.set(sessionId, interval);
  }

  private async finalizeClose(sessionId: string) {
    const salesResult = await prisma.payment.aggregate({
      where: { order: { sessionId }, status: 'PAID' },
      _sum: { amount: true },
    });

    const totalSales = salesResult._sum.amount || 0;

    const session = await prisma.posSession.update({
      where: { id: sessionId },
      data: { closedAt: new Date(), totalSales },
    });

    sseService.broadcast(
      'session:closed',
      {
        sessionId,
        branchId: session.branchId,
        totalSales,
        closedAt: new Date().toISOString(),
      },
      { targetBranchId: session.branchId },
    );

    console.log(`📊 Session closed (branch: ${session.branchId}). Total sales: ₹${totalSales}`);
  }
}

export const sessionService = new SessionService();
export default sessionService;
