import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Application-level error with an HTTP status and a stable machine-readable code.
 * Route handlers can throw these and rely on the central error middleware to
 * serialise them consistently.
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly expose: boolean;

  constructor(
    status: number,
    message: string,
    code = 'APP_ERROR',
    options: { details?: unknown; expose?: boolean; cause?: unknown } = {},
  ) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = options.details;
    this.expose = options.expose ?? status < 500;
    if (options.cause !== undefined) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

export const badRequest = (message: string, code = 'VALIDATION_ERROR', details?: unknown) =>
  new AppError(400, message, code, { details });

export const unauthorized = (message = 'Authentication required', code = 'UNAUTHORIZED') =>
  new AppError(401, message, code);

export const forbidden = (message = 'Insufficient permissions', code = 'FORBIDDEN') =>
  new AppError(403, message, code);

export const notFound = (message = 'Resource not found', code = 'NOT_FOUND') =>
  new AppError(404, message, code);

export const conflict = (message: string, code = 'CONFLICT', details?: unknown) =>
  new AppError(409, message, code, { details });

export const unprocessable = (message: string, code = 'UNPROCESSABLE', details?: unknown) =>
  new AppError(422, message, code, { details });

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/** Wrap an async route handler so rejected promises reach the error middleware. */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => unknown | Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

/** Normalise unknown thrown values (Prisma, JWT, fs, etc.) into an AppError. */
export function toAppError(error: unknown): AppError {
  if (isAppError(error)) return error;

  const candidate = error as {
    status?: number;
    statusCode?: number;
    code?: string;
    message?: string;
    name?: string;
  };

  const status = candidate?.status ?? candidate?.statusCode;
  if (typeof status === 'number' && status >= 400 && status < 600) {
    return new AppError(status, candidate.message || 'Request failed', candidate.code || 'APP_ERROR');
  }

  if (candidate?.code === 'P2022') {
    return new AppError(
      503,
      'Database schema mismatch (missing or extra columns). Run `npx prisma migrate deploy` in backend, or align your DB with prisma/schema.prisma.',
      'DB_SCHEMA_MISMATCH',
    );
  }
  if (candidate?.code === 'P2025') {
    return new AppError(404, 'Resource not found', 'NOT_FOUND');
  }
  if (candidate?.code === 'P2002') {
    return new AppError(409, 'A record with these values already exists', 'CONFLICT');
  }
  if (candidate?.code === 'P2003') {
    return new AppError(409, 'This record is still referenced by other data', 'CONFLICT');
  }
  if (candidate?.name === 'TokenExpiredError') {
    return new AppError(401, 'Token expired', 'TOKEN_EXPIRED');
  }
  if (candidate?.name === 'JsonWebTokenError') {
    return new AppError(401, 'Invalid token', 'UNAUTHORIZED');
  }

  return new AppError(500, 'Internal server error', 'INTERNAL_ERROR', { expose: false });
}
