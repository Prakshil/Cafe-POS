import { Router, type Request, type Response } from 'express';
import prisma from '../lib/prisma.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { asyncHandler } from '../lib/errors.js';
import { branchScope, getRequestedBranchId } from '../lib/branch-access.js';

const router = Router();
router.use(authenticate);
router.use(authorize('ADMIN'));

function branchFilterFor(req: Request) {
  const requested = getRequestedBranchId(req);
  return branchScope(req, requested && requested !== 'all' ? requested : null);
}

router.get(
  '/dashboard',
  asyncHandler(async (req: Request, res: Response) => {
    const branchFilter = branchFilterFor(req);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [todayOrders, todayRevenue, activeSession, recentOrders, topProducts] = await Promise.all([
      prisma.order.count({ where: { ...branchFilter, createdAt: { gte: today } } }),
      prisma.payment.aggregate({
        where: { order: branchFilter, status: 'PAID', createdAt: { gte: today } },
        _sum: { amount: true },
      }),
      prisma.posSession.findFirst({ where: { ...branchFilter, isActive: true } }),
      prisma.order.findMany({
        where: branchFilter,
        take: 20,
        orderBy: { createdAt: 'desc' },
        include: { table: { select: { number: true } }, waiter: { select: { name: true } }, items: true },
      }),
      prisma.orderItem.groupBy({
        by: ['name'],
        where: { order: { ...branchFilter, createdAt: { gte: today } } },
        _sum: { quantity: true, subtotal: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 10,
      }),
    ]);

    const days: { date: string; revenue: number }[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      d.setHours(0, 0, 0, 0);
      const next = new Date(d);
      next.setDate(next.getDate() + 1);
      const rev = await prisma.payment.aggregate({
        where: { order: branchFilter, status: 'PAID', createdAt: { gte: d, lt: next } },
        _sum: { amount: true },
      });
      days.push({ date: d.toISOString().split('T')[0], revenue: rev._sum.amount || 0 });
    }

    const activeTables = await prisma.order.findMany({
      where: { ...branchFilter, status: { notIn: ['PAID', 'CANCELLED'] } },
      select: { tableId: true },
      distinct: ['tableId'],
    });

    res.json({
      todayOrders,
      todayRevenue: todayRevenue._sum.amount || 0,
      activeTables: activeTables.length,
      activeSession: !!activeSession,
      recentOrders,
      topProducts,
      revenueChart: days,
    });
  }),
);

// GET /api/reports/monthly
router.get(
  '/monthly',
  asyncHandler(async (req: Request, res: Response) => {
    const m = Math.min(12, Math.max(1, parseInt(String(req.query.month), 10) || new Date().getMonth() + 1));
    const y = Math.max(1970, parseInt(String(req.query.year), 10) || new Date().getFullYear());
    const start = new Date(y, m - 1, 1);
    const end = new Date(y, m, 0, 23, 59, 59);

    const branchFilter = branchFilterFor(req);

    const [orders, revenue, topProducts] = await Promise.all([
      prisma.order.findMany({
        where: { ...branchFilter, createdAt: { gte: start, lte: end } },
        include: {
          items: true,
          table: { select: { number: true } },
          waiter: { select: { name: true } },
          payment: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.payment.aggregate({
        where: { order: branchFilter, status: 'PAID', createdAt: { gte: start, lte: end } },
        _sum: { amount: true },
      }),
      prisma.orderItem.groupBy({
        by: ['name'],
        where: { order: { ...branchFilter, createdAt: { gte: start, lte: end } } },
        _sum: { quantity: true, subtotal: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 10,
      }),
    ]);

    res.json({
      month: m,
      year: y,
      totalRevenue: revenue._sum.amount || 0,
      totalOrders: orders.length,
      orders,
      topProducts,
    });
  }),
);

export default router;
