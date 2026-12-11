import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Lightweight request logging with a correlation id. The SSE endpoint is
 * excluded because its request stays open for the lifetime of the connection.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const requestId = req.header('x-request-id') || randomUUID();
  res.setHeader('X-Request-Id', requestId);

  if (req.path === '/api/events') {
    next();
    return;
  }

  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const line = `${req.method} ${req.originalUrl} ${res.statusCode} ${durationMs.toFixed(1)}ms [${requestId}]`;
    if (res.statusCode >= 500) console.error(line);
    else if (res.statusCode >= 400 && process.env.NODE_ENV === 'development') console.warn(line);
  });

  next();
}
