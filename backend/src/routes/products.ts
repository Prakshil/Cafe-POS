import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { withFallbackProductImages } from '../services/product-image.service.js';
import { asyncHandler, badRequest, conflict, notFound } from '../lib/errors.js';
import { idSchema, moneySchema, parseInput } from '../lib/validation.js';
import type { Prisma } from '../../prisma/generated/prisma/client.js';
import '../types/index.js';

const categoriesRouter = Router();
const productsRouter = Router();

const nameSchema = z.string().trim().min(1, 'is required').max(120);
const optionalText = (max: number) => z.string().trim().max(max).optional();
const taxPercentSchema = z.number().finite().min(0, 'must be zero or greater').max(100, 'must be 100 or less');

const categoryCreateSchema = z.object({
  name: nameSchema,
  icon: optionalText(64),
  sortOrder: z.number().int().min(0).max(100_000).optional(),
});

const categoryUpdateSchema = categoryCreateSchema.partial();

const variantOptionSchema = z.object({
  label: z.string().trim().min(1).max(80),
  extraPrice: moneySchema.default(0),
});

const variantSchema = z.object({
  name: z.string().trim().min(1).max(80),
  options: z.array(variantOptionSchema).min(1).max(50),
});

const toppingSchema = z.object({
  name: z.string().trim().min(1).max(80),
  price: moneySchema,
});

const productCreateSchema = z.object({
  name: nameSchema,
  price: moneySchema,
  description: optionalText(2000),
  imageUrl: optionalText(2048),
  categoryId: idSchema,
  taxPercent: taxPercentSchema.optional(),
  variants: z.array(variantSchema).max(20).optional(),
  toppings: z.array(toppingSchema).max(50).optional(),
});

// Update is a partial create; client payloads may also include a stray `id`,
// which zod strips rather than rejecting.
const productUpdateSchema = productCreateSchema.partial().extend({
  isActive: z.boolean().optional(),
});

const productQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(15),
  categoryId: idSchema.optional(),
  active: z.enum(['true', 'false']).optional(),
  search: z.string().trim().max(120).optional(),
  withFallbackImages: z.enum(['true', 'false', '1', '0']).optional(),
});

const productInclude = {
  category: { select: { id: true, name: true, icon: true } },
  variants: true,
  toppings: true,
} satisfies Prisma.ProductInclude;

async function assertCategoryExists(categoryId: string): Promise<void> {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true },
  });
  if (!category) throw badRequest('Category not found', 'CATEGORY_NOT_FOUND');
}

// ─── Categories ─────────────────────────────────────

categoriesRouter.get(
  '/',
  authenticate,
  asyncHandler(async (_req: Request, res: Response) => {
    const categories = await prisma.category.findMany({
      include: { _count: { select: { products: true } } },
      orderBy: { sortOrder: 'asc' },
    });
    res.json(categories);
  }),
);

// POST /api/categories
categoriesRouter.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const input = parseInput(categoryCreateSchema, req.body, 'INVALID_CATEGORY');

    const category = await prisma.category.create({
      data: {
        name: input.name,
        icon: input.icon ?? null,
        sortOrder: input.sortOrder ?? 0,
      },
    });
    res.status(201).json(category);
  }),
);

// PATCH /api/categories/:id
categoriesRouter.patch(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const categoryId = parseInput(idSchema, req.params.id, 'INVALID_CATEGORY_ID');
    const input = parseInput(categoryUpdateSchema, req.body, 'INVALID_CATEGORY');

    const data: Prisma.CategoryUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.icon !== undefined) data.icon = input.icon || null;
    if (input.sortOrder !== undefined) data.sortOrder = input.sortOrder;

    const category = await prisma.category.update({ where: { id: categoryId }, data });
    res.json(category);
  }),
);

// DELETE /api/categories/:id
categoriesRouter.delete(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const categoryId = parseInput(idSchema, req.params.id, 'INVALID_CATEGORY_ID');

    const productCount = await prisma.product.count({ where: { categoryId } });
    if (productCount > 0) {
      throw conflict(
        `Cannot delete: ${productCount} product${productCount === 1 ? '' : 's'} in this category`,
        'CATEGORY_NOT_EMPTY',
        { productCount },
      );
    }

    await prisma.category.delete({ where: { id: categoryId } });
    res.json({ message: 'Category deleted' });
  }),
);

// ─── Products ───────────────────────────────────────

// GET /api/products
productsRouter.get(
  '/',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const query = parseInput(productQuerySchema, req.query, 'INVALID_QUERY');

    const where: Prisma.ProductWhereInput = {};
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.active) where.isActive = query.active === 'true';
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const includeFallbackImages =
      query.withFallbackImages === 'true' || query.withFallbackImages === '1';

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: productInclude,
        orderBy: { name: 'asc' },
        skip,
        take: query.limit,
      }),
      prisma.product.count({ where }),
    ]);

    const data = includeFallbackImages ? await withFallbackProductImages(products) : products;

    res.json({
      data,
      pagination: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit),
      },
    });
  }),
);

// GET /api/products/:id
productsRouter.get(
  '/:id',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const productId = parseInput(idSchema, req.params.id, 'INVALID_PRODUCT_ID');

    const product = await prisma.product.findUnique({
      where: { id: productId },
      include: { category: true, variants: true, toppings: true },
    });
    if (!product) throw notFound('Product not found', 'PRODUCT_NOT_FOUND');

    res.json(product);
  }),
);

// POST /api/products
productsRouter.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const input = parseInput(productCreateSchema, req.body, 'INVALID_PRODUCT');
    await assertCategoryExists(input.categoryId);

    const product = await prisma.product.create({
      data: {
        name: input.name,
        price: input.price,
        description: input.description || null,
        imageUrl: input.imageUrl || null,
        categoryId: input.categoryId,
        taxPercent: input.taxPercent ?? 5,
        variants: input.variants?.length
          ? {
              create: input.variants.map((variant) => ({
                name: variant.name,
                options: variant.options as Prisma.InputJsonValue,
              })),
            }
          : undefined,
        toppings: input.toppings?.length ? { create: input.toppings } : undefined,
      },
      include: { category: true, variants: true, toppings: true },
    });

    res.status(201).json(product);
  }),
);

// PATCH /api/products/:id
productsRouter.patch(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const productId = parseInput(idSchema, req.params.id, 'INVALID_PRODUCT_ID');
    const input = parseInput(productUpdateSchema, req.body, 'INVALID_PRODUCT');

    if (input.categoryId !== undefined) await assertCategoryExists(input.categoryId);

    const data: Prisma.ProductUncheckedUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.price !== undefined) data.price = input.price;
    if (input.description !== undefined) data.description = input.description || null;
    if (input.imageUrl !== undefined) data.imageUrl = input.imageUrl || null;
    if (input.categoryId !== undefined) data.categoryId = input.categoryId;
    if (input.taxPercent !== undefined) data.taxPercent = input.taxPercent;
    if (input.isActive !== undefined) data.isActive = input.isActive;

    // Replace relations atomically: a failed insert must not leave a product
    // with its variants/toppings deleted.
    await prisma.$transaction(async (tx) => {
      await tx.product.update({ where: { id: productId }, data });

      if (input.variants !== undefined) {
        await tx.variant.deleteMany({ where: { productId } });
        if (input.variants.length > 0) {
          await tx.variant.createMany({
            data: input.variants.map((variant) => ({
              productId,
              name: variant.name,
              options: variant.options as Prisma.InputJsonValue,
            })),
          });
        }
      }

      if (input.toppings !== undefined) {
        await tx.topping.deleteMany({ where: { productId } });
        if (input.toppings.length > 0) {
          await tx.topping.createMany({
            data: input.toppings.map((topping) => ({
              productId,
              name: topping.name,
              price: topping.price,
            })),
          });
        }
      }
    });

    const updated = await prisma.product.findUnique({
      where: { id: productId },
      include: { category: true, variants: true, toppings: true },
    });
    if (!updated) throw notFound('Product not found', 'PRODUCT_NOT_FOUND');

    res.json(updated);
  }),
);

// DELETE /api/products/:id (soft delete)
productsRouter.delete(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const productId = parseInput(idSchema, req.params.id, 'INVALID_PRODUCT_ID');

    await prisma.product.update({
      where: { id: productId },
      data: { isActive: false },
    });
    res.json({ message: 'Product deactivated' });
  }),
);

export default { categories: categoriesRouter, products: productsRouter };
