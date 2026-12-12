import prisma from '../lib/prisma.js';
import type { PaymentConfig } from '../../prisma/generated/prisma/client.js';

/**
 * Payment configuration changes rarely (an admin toggles a method) but is read
 * on hot paths: every payment initiation and every self-order page load. A
 * short TTL cache keeps that off the database without making an admin's change
 * invisible for long.
 */
const CACHE_TTL_MS = 30_000;
/** A missing row is cached briefly so a burst of requests cannot stampede the DB. */
const NULL_CACHE_TTL_MS = 5_000;

const DEFAULT_CONFIG = { cashEnabled: true, cardEnabled: true, upiEnabled: false } as const;

interface CacheEntry {
  value: PaymentConfig | null;
  expiresAt: number;
}

let cache: CacheEntry | null = null;

/** Drop the cached configuration; call after any write to the row. */
export function invalidatePaymentConfigCache(): void {
  cache = null;
}

/** Load the singleton configuration, or null if it has not been created yet. */
export async function getPaymentConfig(): Promise<PaymentConfig | null> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) {
    return cache.value;
  }

  const value = await prisma.paymentConfig.findUnique({ where: { id: 'singleton' } });
  cache = {
    value,
    expiresAt: now + (value ? CACHE_TTL_MS : NULL_CACHE_TTL_MS),
  };
  return value;
}

/** Load the singleton configuration, creating it with safe defaults if absent. */
export async function getOrCreatePaymentConfig(): Promise<PaymentConfig> {
  const existing = await getPaymentConfig();
  if (existing) return existing;

  const created = await prisma.paymentConfig.upsert({
    where: { id: 'singleton' },
    update: {},
    create: { id: 'singleton', ...DEFAULT_CONFIG },
  });

  cache = { value: created, expiresAt: Date.now() + CACHE_TTL_MS };
  return created;
}
