import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { AppError, asyncHandler, badRequest } from '../lib/errors.js';
import { parseInput } from '../lib/validation.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = Router();

const imageQuerySchema = z.object({
  url: z.string().trim().url('must be a valid URL'),
});

/** Only Unsplash CDN images are proxied; arbitrary URLs must not be fetched. */
const ALLOWED_HOSTS = new Set(['images.unsplash.com']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;

interface CachedImage {
  body: Buffer;
  contentType: string;
  expiresAt: number;
}

const cache = new Map<string, CachedImage>();

function sendImage(res: Response, body: Buffer, contentType: string): void {
  res.status(200);
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.send(body);
}

// GET /api/product-images?url=<encoded Unsplash CDN URL>
router.get(
  '/',
  rateLimit({ windowMs: 60_000, max: 120, keyPrefix: 'product-image' }),
  asyncHandler(async (req: Request, res: Response) => {
    const { url } = parseInput(imageQuerySchema, req.query, 'INVALID_IMAGE_URL');

    let target: URL;
    try {
      target = new URL(url);
    } catch {
      throw badRequest('Invalid image URL', 'INVALID_IMAGE_URL');
    }

    if (target.protocol !== 'https:' || !ALLOWED_HOSTS.has(target.hostname.toLowerCase())) {
      throw badRequest('Image host is not allowed', 'INVALID_IMAGE_HOST');
    }

    const cacheKey = target.toString();
    const cached = cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      sendImage(res, cached.body, cached.contentType);
      return;
    }
    if (cached) cache.delete(cacheKey);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    try {
      const upstream = await fetch(target, {
        signal: controller.signal,
        redirect: 'error',
        headers: { Accept: 'image/avif,image/webp,image/jpeg,image/png,image/*' },
      });

      if (!upstream.ok || !upstream.body) {
        throw new AppError(502, 'Image provider request failed', 'IMAGE_FETCH_FAILED');
      }

      const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim();
      if (!contentType.startsWith('image/')) {
        throw new AppError(502, 'Image provider returned a non-image response', 'IMAGE_FETCH_FAILED');
      }

      const declaredLength = Number(upstream.headers.get('content-length') || 0);
      if (declaredLength > MAX_IMAGE_BYTES) {
        throw new AppError(413, 'Image is too large', 'IMAGE_TOO_LARGE');
      }

      const body = Buffer.from(await upstream.arrayBuffer());
      if (body.length > MAX_IMAGE_BYTES) {
        throw new AppError(413, 'Image is too large', 'IMAGE_TOO_LARGE');
      }

      if (cache.size >= MAX_CACHE_ENTRIES) {
        const oldest = cache.keys().next().value;
        if (oldest) cache.delete(oldest);
      }
      cache.set(cacheKey, { body, contentType, expiresAt: Date.now() + CACHE_TTL_MS });
      sendImage(res, body, contentType);
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(502, 'Failed to load image', 'IMAGE_FETCH_FAILED', { cause: err });
    } finally {
      clearTimeout(timer);
    }
  }),
);

export default router;
