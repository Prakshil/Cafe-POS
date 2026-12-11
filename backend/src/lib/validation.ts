import { z, type ZodType } from 'zod';
import { badRequest } from './errors.js';

/** Parse untrusted input and convert Zod failures into a 400 AppError. */
export function parseInput<T>(schema: ZodType<T>, value: unknown, code = 'VALIDATION_ERROR'): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    const message = first ? `${first.path.join('.') || 'request'}: ${first.message}` : 'Invalid request data';
    throw badRequest(message, code, result.error.flatten());
  }
  return result.data;
}

export const idSchema = z.string().trim().min(1, 'is required').max(64);

export const branchIdSchema = idSchema;

export const moneySchema = z
  .number()
  .finite()
  .min(0, 'must be zero or greater')
  .max(10_000_000, 'is unrealistically large');

export const emailSchema = z.string().trim().toLowerCase().email('must be a valid email address');

export const passwordSchema = z.string().min(8, 'must be at least 8 characters').max(128);

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const orderStatusSchema = z.enum([
  'CREATED',
  'SENT',
  'PENDING',
  'COOKING',
  'READY',
  'SERVED',
  'PAYMENT_PENDING',
  'PAID',
  'CANCELLED',
]);

export const itemStatusSchema = z.enum(['PENDING', 'COOKING', 'READY', 'SERVED']);

export const paymentMethodSchema = z.enum(['CASH', 'CARD', 'UPI']);
