import type { NextFunction, Request, Response } from 'express';
import { AppError, toAppError } from '../lib/errors.js';

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' });
}

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  let appError: AppError;

  // body-parser throws SyntaxError for malformed JSON.
  if (
    error instanceof SyntaxError &&
    'status' in error &&
    (error as SyntaxError & { status?: number }).status === 400
  ) {
    appError = new AppError(400, 'Malformed JSON request body', 'INVALID_JSON');
  } else {
    appError = toAppError(error);
  }

  if (appError.status >= 500) {
    console.error(`[${req.method} ${req.originalUrl}]`, error);
  }

  const body: Record<string, unknown> = {
    error: appError.expose ? appError.message : 'Internal server error',
    code: appError.code,
  };

  if (appError.details !== undefined && appError.expose) {
    body.details = appError.details;
  }

  if (process.env.NODE_ENV === 'development' && appError.status >= 500) {
    body.stack = (error as Error)?.stack;
  }

  res.status(appError.status).json(body);
}
