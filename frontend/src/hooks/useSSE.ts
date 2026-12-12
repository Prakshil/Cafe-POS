import { useEffect, useRef } from 'react';
import { useAuthStore } from '../store/useAuthStore';
import { realtime, type SSEOptions } from '../lib/sse';

export type { SSEOptions };

/**
 * Subscribe a component to the shared realtime stream.
 *
 * All callers share one EventSource (see `lib/sse.ts`); this hook only keeps the
 * subscription's callbacks fresh and tears it down when the user logs out.
 * The public shape is unchanged, so existing call sites keep working.
 */
export function useSSE(options: SSEOptions) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  // Keep the latest callbacks without re-subscribing on every render.
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!isAuthenticated) return;
    return realtime.subscribe(() => optionsRef.current);
  }, [isAuthenticated]);
}
