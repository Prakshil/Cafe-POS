import type { Request } from 'express';
import prisma from './prisma.js';
import { forbidden, notFound, badRequest } from './errors.js';
import '../types/index.js';

export const BRANCH_HEADER = 'x-branch-id';

/** Branch id explicitly requested through ?branchId= or the X-Branch-Id header. */
export function getRequestedBranchId(req: Request): string | undefined {
  const queryValue = typeof req.query.branchId === 'string' ? req.query.branchId.trim() : '';
  if (queryValue) return queryValue;

  const headerValue = req.headers[BRANCH_HEADER];
  const header = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  return header?.trim() || undefined;
}

export function isAdmin(req: Request): boolean {
  return req.user?.role === 'ADMIN';
}

/**
 * Throws unless the authenticated user may act on the given branch.
 * Admins have cross-branch access; every other role must be a member.
 */
export function assertBranchAccess(req: Request, branchId: string): void {
  const user = req.user;
  if (!user) throw forbidden('Authentication required', 'UNAUTHORIZED');
  if (user.role === 'ADMIN') return;

  if (!branchId || !user.branchIds.includes(branchId)) {
    throw forbidden('You do not have access to this branch', 'BRANCH_FORBIDDEN');
  }
}

export async function assertBranchExists(branchId: string): Promise<void> {
  const branch = await prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
  if (!branch) throw notFound('Branch not found', 'BRANCH_NOT_FOUND');
}

/**
 * Resolve the branch a request is operating on.
 *
 * - An explicit branch is validated against the caller's memberships.
 * - Without an explicit branch, members fall back to their first branch.
 * - Admins without an explicit branch return null (meaning "all branches" for
 *   read queries); write/session routes should require an explicit branch.
 */
export function resolveBranchId(req: Request, options: { required?: boolean } = {}): string | null {
  const explicit = getRequestedBranchId(req);

  if (explicit) {
    assertBranchAccess(req, explicit);
    return explicit;
  }

  const user = req.user;
  if (!user) throw forbidden('Authentication required', 'UNAUTHORIZED');

  if (user.role !== 'ADMIN' && user.branchIds.length > 0) {
    return user.branchIds[0];
  }

  if (options.required) {
    throw badRequest('A branch must be selected', 'BRANCH_REQUIRED');
  }

  return null;
}

/** Branch filter fragment for Prisma queries, scoped to what the user may see. */
export function branchScope(req: Request, requestedBranchId?: string | null): { branchId?: string | { in: string[] } } {
  if (requestedBranchId) {
    assertBranchAccess(req, requestedBranchId);
    return { branchId: requestedBranchId };
  }

  const user = req.user;
  if (!user) throw forbidden('Authentication required', 'UNAUTHORIZED');

  if (user.role === 'ADMIN') return {};

  if (user.branchIds.length === 0) {
    // Return a filter that can never match rather than leaking every branch.
    return { branchId: { in: [] } };
  }

  return { branchId: { in: user.branchIds } };
}

/** Load a branch-scoped order and assert the caller can access its branch. */
export async function findAccessibleOrder(req: Request, orderId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw notFound('Order not found', 'ORDER_NOT_FOUND');
  assertBranchAccess(req, order.branchId);
  return order;
}

export async function findAccessibleTable(req: Request, tableId: string) {
  const table = await prisma.table.findUnique({
    where: { id: tableId },
    include: { floor: { select: { id: true, name: true, branchId: true } } },
  });
  if (!table) throw notFound('Table not found', 'TABLE_NOT_FOUND');
  assertBranchAccess(req, table.floor.branchId);
  return table;
}
