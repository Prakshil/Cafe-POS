import prisma from './prisma.js';
import { Prisma } from '../../prisma/generated/prisma/client.js';
import { AppError } from './errors.js';

/**
 * True for errors Postgres/Prisma raise when a serializable transaction loses a
 * race (serialization failure, deadlock) and can safely be retried.
 */
export function isRetryableTransactionError(error: unknown): boolean {
  const candidate = error as { code?: string; message?: string };
  return (
    candidate?.code === 'P2034' ||
    candidate?.code === 'P2028' ||
    /could not serialize|serializ|deadlock/i.test(candidate?.message ?? '')
  );
}

export interface SerializableRetryOptions {
  /** Total number of attempts, including the first. Defaults to 5. */
  retries?: number;
}

/**
 * Run `operation` inside a SERIALIZABLE transaction, retrying the whole
 * transaction when it loses a serialization race.
 *
 * This is what makes "check for a row, then insert if absent" safe under
 * concurrency: two callers doing the same read-then-write become a
 * serialization conflict, and the loser retries and observes the winner's
 * committed row instead of creating a duplicate.
 *
 * Application errors (AppError) are never retried — they represent a valid
 * business outcome such as a 409.
 */
export async function withSerializableRetry<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
  options: SerializableRetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, options.retries ?? 5);
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      lastError = error;
      if (
        error instanceof AppError ||
        !isRetryableTransactionError(error) ||
        attempt >= maxAttempts
      ) {
        throw error;
      }
    }
  }

  throw lastError;
}
