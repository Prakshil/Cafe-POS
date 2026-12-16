import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { signInviteToken } from '../lib/jwt.js';
import { sendInviteEmail } from '../services/email.service.js';
import { AppError, asyncHandler, badRequest, conflict, notFound } from '../lib/errors.js';
import { emailSchema, idSchema, parseInput } from '../lib/validation.js';
import type { Prisma } from '../../prisma/generated/prisma/client.js';
import '../types/index.js';

const router = Router();

router.use(authenticate);
router.use(authorize('ADMIN'));

const roleSchema = z.enum(['WAITER', 'KITCHEN', 'CASHIER', 'ADMIN']);

const staffQuerySchema = z.object({
  branchId: idSchema.optional(),
});

const inviteSchema = z.object({
  email: emailSchema,
  role: roleSchema,
  name: z.string().trim().max(120).optional(),
  branchIds: z.array(idSchema).max(50).optional(),
});

const roleUpdateSchema = z.object({ role: roleSchema });

const branchesUpdateSchema = z.object({ branchIds: z.array(idSchema).max(50) });

const staffSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  status: true,
  emailVerified: true,
  createdAt: true,
  branches: { select: { id: true, name: true } },
} satisfies Prisma.UserSelect;

/** Reject unknown branch ids before touching a user's branch assignments. */
async function assertBranchesExist(branchIds: string[]): Promise<string[]> {
  const unique = [...new Set(branchIds)];
  if (unique.length === 0) return unique;

  const found = await prisma.branch.findMany({
    where: { id: { in: unique } },
    select: { id: true },
  });

  if (found.length !== unique.length) {
    const foundIds = new Set(found.map((branch) => branch.id));
    const missing = unique.filter((id) => !foundIds.has(id));
    throw badRequest('One or more branches do not exist', 'BRANCH_NOT_FOUND', { missing });
  }

  return unique;
}

// GET /api/admin/staff — List staff, optional branch filter
router.get(
  '/staff',
  asyncHandler(async (req: Request, res: Response) => {
    const query = parseInput(staffQuerySchema, req.query, 'INVALID_QUERY');

    const where: Prisma.UserWhereInput = {};
    if (query.branchId) where.branches = { some: { id: query.branchId } };

    const staff = await prisma.user.findMany({
      where,
      select: staffSelect,
      orderBy: { createdAt: 'desc' },
    });

    res.json(staff);
  }),
);

// POST /api/admin/staff — Invite new staff
router.post(
  '/staff',
  asyncHandler(async (req: Request, res: Response) => {
    const input = parseInput(inviteSchema, req.body, 'INVALID_INVITE');

    const existing = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (existing) throw conflict('A user with this email already exists', 'EMAIL_IN_USE');

    // Fall back to the first branch when none was supplied so the invitee is
    // never left without a branch (which would hide every screen from them).
    let branchIds = await assertBranchesExist(input.branchIds ?? []);
    if (branchIds.length === 0) {
      const firstBranch = await prisma.branch.findFirst({
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (!firstBranch) {
        throw badRequest('Create at least one branch before inviting staff', 'BRANCH_REQUIRED');
      }
      branchIds = [firstBranch.id];
    }

    const token = signInviteToken({ email: input.email, role: input.role });

    const user = await prisma.user.create({
      data: {
        email: input.email,
        name: input.name || null,
        role: input.role,
        status: 'PENDING',
        verifyToken: token,
        branches: { connect: branchIds.map((id) => ({ id })) },
      },
      select: staffSelect,
    });

    // The account already exists, so a mail failure must not fail the invite.
    // The admin can resend from the staff list once SMTP recovers.
    let emailSent = true;
    let emailError: string | null = null;
    try {
      await sendInviteEmail(input.email, input.role, token);
    } catch (error) {
      emailSent = false;
      emailError = error instanceof Error ? error.message : 'Unknown email error';
      console.error('Invite email failed:', error);
    }

    res.status(201).json({
      ...user,
      emailSent,
      message: emailSent
        ? 'Invite email sent.'
        : `Invite created, but email could not be sent: ${emailError ?? 'Unknown email error'}`,
    });
  }),
);

// PATCH /api/admin/staff/:id/role — Change role
router.patch(
  '/staff/:id/role',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = parseInput(idSchema, req.params.id, 'INVALID_STAFF_ID');
    const input = parseInput(roleUpdateSchema, req.body, 'INVALID_ROLE');

    const user = await prisma.user.update({
      where: { id: userId },
      data: { role: input.role },
      select: staffSelect,
    });

    res.json(user);
  }),
);

// PATCH /api/admin/staff/:id/branches — Update staff branch assignments
router.patch(
  '/staff/:id/branches',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = parseInput(idSchema, req.params.id, 'INVALID_STAFF_ID');
    const input = parseInput(branchesUpdateSchema, req.body, 'INVALID_BRANCHES');

    const branchIds = await assertBranchesExist(input.branchIds);

    const user = await prisma.user.update({
      where: { id: userId },
      data: { branches: { set: branchIds.map((id) => ({ id })) } },
      select: staffSelect,
    });

    res.json(user);
  }),
);

// POST /api/admin/staff/:id/resend-invite — Resend invite email
router.post(
  '/staff/:id/resend-invite',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = parseInput(idSchema, req.params.id, 'INVALID_STAFF_ID');

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true, status: true },
    });
    if (!user) throw notFound('User not found', 'USER_NOT_FOUND');
    if (user.status !== 'PENDING') throw badRequest('User is already active', 'USER_ALREADY_ACTIVE');

    const token = signInviteToken({ email: user.email, role: user.role });

    await prisma.user.update({
      where: { id: userId },
      data: { verifyToken: token },
    });

    try {
      await sendInviteEmail(user.email, user.role, token);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown email error';
      console.error('Resend invite email failed:', error);
      throw new AppError(
        502,
        `Invite link was refreshed, but the email could not be sent: ${reason}`,
        'EMAIL_SEND_FAILED',
        { expose: true, cause: error },
      );
    }

    res.json({ message: 'Invite resent successfully' });
  }),
);

// DELETE /api/admin/staff/:id — Disable user
router.delete(
  '/staff/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = parseInput(idSchema, req.params.id, 'INVALID_STAFF_ID');

    if (userId === req.user!.userId) {
      throw badRequest('Cannot disable your own account', 'CANNOT_DISABLE_SELF');
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: { status: 'DISABLED' },
      select: staffSelect,
    });

    res.json(user);
  }),
);

// PATCH /api/admin/staff/:id/enable — Restore user access
router.patch(
  '/staff/:id/enable',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = parseInput(idSchema, req.params.id, 'INVALID_STAFF_ID');

    const user = await prisma.user.update({
      where: { id: userId },
      data: { status: 'ACTIVE' },
      select: staffSelect,
    });

    res.json(user);
  }),
);

// DELETE /api/admin/staff/:id/permanent — Hard delete user
router.delete(
  '/staff/:id/permanent',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = parseInput(idSchema, req.params.id, 'INVALID_STAFF_ID');

    if (userId === req.user!.userId) {
      throw badRequest('Cannot delete your own account', 'CANNOT_DELETE_SELF');
    }

    // History (orders/sessions/payments) references the user with a restrict
    // constraint. Explain the situation instead of surfacing a raw FK error.
    const [orderCount, sessionCount, paymentCount] = await Promise.all([
      prisma.order.count({ where: { waiterId: userId } }),
      prisma.posSession.count({ where: { openedById: userId } }),
      prisma.payment.count({ where: { confirmedById: userId } }),
    ]);

    if (orderCount + sessionCount + paymentCount > 0) {
      throw conflict(
        'Cannot permanently delete: this user is referenced by orders, sessions or payments. Disable the account instead.',
        'USER_IN_USE',
        { orderCount, sessionCount, paymentCount },
      );
    }

    await prisma.user.delete({ where: { id: userId } });

    res.json({ message: 'User permanently deleted' });
  }),
);

export default router;
