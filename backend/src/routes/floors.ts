import { Router, type Request, type Response } from 'express';
import prisma from '../lib/prisma.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import sseService from '../services/sse.service.js';
import { asyncHandler, badRequest, conflict, notFound } from '../lib/errors.js';
import {
  getRequestedBranchId,
  assertBranchAccess,
  assertBranchExists,
  branchScope,
} from '../lib/branch-access.js';
import '../types/index.js';

const router = Router();
const TABLE_SHAPES = ['ROUND', 'SQUARE', 'RECTANGLE'] as const;

router.use(authenticate);

function param(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

function parseId(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw badRequest(`${field} is required`, 'VALIDATION_ERROR');
  return value.trim();
}

function parseInteger(value: unknown, field: string, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw badRequest(`${field} must be a whole number between ${min} and ${max}`, 'VALIDATION_ERROR');
  }
  return parsed;
}

function parseCoordinate(value: unknown, field: string): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) throw badRequest(`${field} must be a number`, 'VALIDATION_ERROR');
  return parsed;
}

function parseShape(value: unknown): (typeof TABLE_SHAPES)[number] | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !TABLE_SHAPES.includes(value as (typeof TABLE_SHAPES)[number])) {
    throw badRequest(`shape must be one of ${TABLE_SHAPES.join(', ')}`, 'VALIDATION_ERROR');
  }
  return value as (typeof TABLE_SHAPES)[number];
}

async function findFloorOrThrow(floorId: string) {
  const floor = await prisma.floor.findUnique({ where: { id: floorId } });
  if (!floor) throw notFound('Floor not found', 'FLOOR_NOT_FOUND');
  return floor;
}

// GET /api/floors — Floors with tables, scoped to the caller's branches.
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const where = branchScope(req, getRequestedBranchId(req) ?? null);

    const floors = await prisma.floor.findMany({
      where,
      include: { tables: { orderBy: { number: 'asc' } } },
      orderBy: { createdAt: 'asc' },
    });

    const tableIds = floors.flatMap((floor) => floor.tables.map((table) => table.id));
    const tableOrderMap = new Map<string, string>();

    if (tableIds.length > 0) {
      const active = await prisma.order.findMany({
        where: { tableId: { in: tableIds }, status: { notIn: ['PAID', 'CANCELLED'] } },
        select: { id: true, tableId: true },
      });
      for (const row of active) tableOrderMap.set(row.tableId, row.id);
    }

    const payload = floors.map((floor) => ({
      ...floor,
      tables: floor.tables.map((table) => ({
        ...table,
        isOccupied: tableOrderMap.has(table.id),
        activeOrderId: tableOrderMap.get(table.id) || null,
      })),
    }));

    res.json(payload);
  }),
);

// POST /api/floors — Create a floor (admin).
router.post(
  '/',
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) throw badRequest('Name is required', 'NAME_REQUIRED');

    const branchId = parseId(req.body?.branchId, 'branchId');
    assertBranchAccess(req, branchId);
    await assertBranchExists(branchId);

    const floor = await prisma.floor.create({ data: { name, branchId } });
    res.status(201).json(floor);
  }),
);

// PATCH /api/floors/:id — Update a floor (admin).
router.patch(
  '/:id',
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const floor = await findFloorOrThrow(param(req.params.id));
    assertBranchAccess(req, floor.branchId);

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) throw badRequest('Name is required', 'NAME_REQUIRED');

    const updated = await prisma.floor.update({ where: { id: floor.id }, data: { name } });
    res.json(updated);
  }),
);

// DELETE /api/floors/:id — Delete a floor (admin).
router.delete(
  '/:id',
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const floor = await findFloorOrThrow(param(req.params.id));
    assertBranchAccess(req, floor.branchId);
    await prisma.floor.delete({ where: { id: floor.id } });
    res.json({ message: 'Floor deleted' });
  }),
);

// GET /api/floors/:floorId/tables — Tables on a floor.
router.get(
  '/:floorId/tables',
  asyncHandler(async (req: Request, res: Response) => {
    const floor = await findFloorOrThrow(param(req.params.floorId));
    assertBranchAccess(req, floor.branchId);

    const tables = await prisma.table.findMany({
      where: { floorId: floor.id },
      orderBy: { number: 'asc' },
    });
    res.json(tables);
  }),
);

// POST /api/floors/:floorId/tables — Add a table (admin).
router.post(
  '/:floorId/tables',
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const floor = await findFloorOrThrow(param(req.params.floorId));
    assertBranchAccess(req, floor.branchId);

    const number = parseInteger(req.body?.number, 'number', 1, 10_000);
    const seats = req.body?.seats === undefined ? 4 : parseInteger(req.body.seats, 'seats', 1, 100);
    const shape = parseShape(req.body?.shape) ?? 'SQUARE';
    const posX = req.body?.posX === undefined ? 50 : parseCoordinate(req.body.posX, 'posX');
    const posY = req.body?.posY === undefined ? 50 : parseCoordinate(req.body.posY, 'posY');

    const existing = await prisma.table.findUnique({
      where: { floorId_number: { floorId: floor.id, number } },
      select: { id: true },
    });
    if (existing) throw conflict(`Table T${number} already exists on this floor`, 'TABLE_EXISTS');

    const table = await prisma.table.create({
      data: { number, seats, shape, posX, posY, floorId: floor.id },
    });
    res.status(201).json(table);
  }),
);

// PATCH /api/floors/tables/:id — Update a table (admin).
router.patch(
  '/tables/:id',
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const table = await prisma.table.findUnique({
      where: { id: param(req.params.id) },
      include: { floor: { select: { branchId: true } } },
    });
    if (!table) throw notFound('Table not found', 'TABLE_NOT_FOUND');
    assertBranchAccess(req, table.floor.branchId);

    const data: Record<string, unknown> = {};
    if (req.body?.number !== undefined) data.number = parseInteger(req.body.number, 'number', 1, 10_000);
    if (req.body?.seats !== undefined) data.seats = parseInteger(req.body.seats, 'seats', 1, 100);
    if (req.body?.shape !== undefined) data.shape = parseShape(req.body.shape);
    if (req.body?.posX !== undefined) data.posX = parseCoordinate(req.body.posX, 'posX');
    if (req.body?.posY !== undefined) data.posY = parseCoordinate(req.body.posY, 'posY');
    if (req.body?.isActive !== undefined) data.isActive = Boolean(req.body.isActive);

    const updated = await prisma.table.update({ where: { id: table.id }, data });
    sseService.broadcast(
      'floor:table_updated',
      { table: updated },
      { targetBranchId: table.floor.branchId },
    );
    res.json(updated);
  }),
);

// DELETE /api/floors/tables/:id — Delete a table (admin).
router.delete(
  '/tables/:id',
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const table = await prisma.table.findUnique({
      where: { id: param(req.params.id) },
      include: { floor: { select: { branchId: true } } },
    });
    if (!table) throw notFound('Table not found', 'TABLE_NOT_FOUND');
    assertBranchAccess(req, table.floor.branchId);

    const activeOrders = await prisma.order.count({
      where: { tableId: table.id, status: { notIn: ['PAID', 'CANCELLED'] } },
    });
    if (activeOrders > 0) {
      throw conflict(`Cannot delete: ${activeOrders} active orders on this table`, 'TABLE_HAS_ACTIVE_ORDERS');
    }

    await prisma.table.delete({ where: { id: table.id } });
    res.json({ message: 'Table deleted' });
  }),
);

export default router;
