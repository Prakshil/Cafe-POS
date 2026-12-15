const PROXIED_HOSTS = new Set(['images.unsplash.com']);

/**
 * Return a browser-safe URL for a product image.
 *
 * Unsplash CDN URLs are served through the backend so the UI does not depend
 * on every client being able to reach images.unsplash.com directly. Stored
 * image URLs from admins are left untouched.
 */
export function displayImageUrl(imageUrl: string | null | undefined): string | null {
  if (!imageUrl) return null;

  try {
    const parsed = new URL(imageUrl);
    if (parsed.protocol !== 'https:' || !PROXIED_HOSTS.has(parsed.hostname.toLowerCase())) {
      return imageUrl;
    }

    const apiBase = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
    return `${apiBase}/product-images?url=${encodeURIComponent(parsed.toString())}`;
  } catch {
    return imageUrl;
  }
}
