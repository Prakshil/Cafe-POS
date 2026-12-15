import { isAppError } from './errors.js';

/**
 * Prisma connection-level failures that are safe to retry for idempotent reads.
 * P1001 is "can't reach database server", P1002 is a connection timeout, and
 * P1008/P1017 cover pool timeouts and dropped connections.
 */
export function isTransientConnectionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const candidate = error as { code?: unknown; message?: unknown };
  const code = typeof candidate.code === 'string' ? candidate.code : '';
  const message = typeof candidate.message === 'string' ? candidate.message : '';

  return (
    code === 'P1001' ||
    code === 'P1002' ||
    code === 'P1008' ||
    code === 'P1017' ||
    /can't reach database server|timed out fetching a new connection|connection closed/i.test(message)
  );
}

export interface RetryOptions {
  /** Total number of attempts, including the first. Defaults to 3. */
  attempts?: number;
  /** Base delay before a retry; grows linearly with the attempt number. Defaults to 150ms. */
  delayMs?: number;
  /** Override which errors are retried. Application errors are never retried. */
  shouldRetry?: (error: unknown) => boolean;
}

/**
 * Retry an idempotent operation when the database connection blips.
 *
 * This is deliberately narrow: business errors (AppError) and validation
 * failures are thrown immediately, so retries never mask a real outcome.
 */
export async function withRetry<T>(operation: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const attempts = Math.max(1, Math.floor(options.attempts ?? 3));
  const delayMs = Math.max(0, options.delayMs ?? 150);
  const shouldRetry = options.shouldRetry ?? isTransientConnectionError;
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (isAppError(error) || !shouldRetry(error) || attempt >= attempts) {
        throw error;
      }
      await new Promise<void>((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }

  throw lastError;
}
