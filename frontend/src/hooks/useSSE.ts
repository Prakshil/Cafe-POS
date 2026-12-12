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

  // Keep the latest callbacks in a ref, updated after render (never during it)
  // so event handlers always see current options without re-subscribing.
  const optionsRef = useRef(options);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    if (!isAuthenticated) return;
    return realtime.subscribe(() => optionsRef.current);
  }, [isAuthenticated]);
}
