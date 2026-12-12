/** A successful lookup is stable for a long time. */
const PEXELS_POSITIVE_TTL_MS = 6 * 60 * 60 * 1000;
/** A miss is retried sooner (the query may just be unusual) but not on every load. */
const PEXELS_NEGATIVE_TTL_MS = 5 * 60 * 1000;
/** A hung Pexels call must not hold a product request open indefinitely. */
const PEXELS_TIMEOUT_MS = 4000;
/** Cap concurrent outbound calls so one product page cannot fan out unbounded. */
const MAX_CONCURRENT_PEXELS = 4;

interface CacheEntry {
  url: string | null;
  expiresAt: number;
}

const productImageCache = new Map<string, CacheEntry>();

let activeRequests = 0;
const waiters: Array<() => void> = [];

/** Take a concurrency slot, waiting for one if all are busy. */
async function acquireSlot(): Promise<void> {
  if (activeRequests < MAX_CONCURRENT_PEXELS) {
    activeRequests += 1;
    return;
  }
  await new Promise<void>((resolve) => waiters.push(resolve));
}

/** Release a slot. If someone is waiting, hand the slot straight to them. */
function releaseSlot(): void {
  const next = waiters.shift();
  if (next) {
    next();
    return;
  }
  activeRequests = Math.max(0, activeRequests - 1);
}

function cleanupProductImageCache() {
  const now = Date.now();
  for (const [key, value] of productImageCache.entries()) {
    if (value.expiresAt <= now) productImageCache.delete(key);
  }
}

function readCache(key: string): CacheEntry | null {
  const cached = productImageCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached;
  if (cached) productImageCache.delete(key);
  return null;
}

function writeCache(key: string, url: string | null): void {
  productImageCache.set(key, {
    url,
    expiresAt: Date.now() + (url ? PEXELS_POSITIVE_TTL_MS : PEXELS_NEGATIVE_TTL_MS),
  });
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PEXELS_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPexelsImage(productName: string): Promise<string | null> {
  const key = productName.trim().toLowerCase();
  if (!key) return null;

  const cached = readCache(key);
  if (cached) return cached.url;

  const pexelsApiKey = (process.env.PEXELS_API_KEY || process.env.VITE_PEXELS_API_KEY || '').trim();
  if (!pexelsApiKey) {
    return null;
  }

  await acquireSlot();
  try {
    // Another request may have filled the cache while this one waited for a slot.
    const rechecked = readCache(key);
    if (rechecked) return rechecked.url;

    const query = encodeURIComponent(`${productName} food`);
    const response = await fetchWithTimeout(
      `https://api.pexels.com/v1/search?query=${query}&per_page=1`,
      { headers: { Authorization: pexelsApiKey } },
    );

    if (!response.ok) {
      writeCache(key, null);
      return null;
    }

    const data = (await response.json()) as {
      photos?: Array<{ src?: { medium?: string } }>;
    };

    const imageUrl = data.photos?.[0]?.src?.medium || null;
    writeCache(key, imageUrl);
    return imageUrl;
  } catch {
    // Timeout, network error, or malformed payload — remember the miss briefly
    // so a broken upstream does not turn every page load into a slow retry.
    writeCache(key, null);
    return null;
  } finally {
    releaseSlot();
  }
}

type ProductWithImage = {
  name: string;
  imageUrl: string | null;
};

export async function withFallbackProductImages<T extends ProductWithImage>(products: T[]): Promise<T[]> {
  cleanupProductImageCache();

  return Promise.all(
    products.map(async (product) => {
      if (product.imageUrl) return product;

      const fallbackImage = await fetchPexelsImage(product.name);
      return {
        ...product,
        imageUrl: fallbackImage,
      };
    }),
  );
}
