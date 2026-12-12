import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // SSE invalidates queries when data actually changes, so a longer
      // staleTime is safe and avoids refetching on every mount.
      staleTime: 60 * 1000,
      gcTime: 5 * 60 * 1000,
      // Retry transient failures, never client errors (4xx).
      retry: (failureCount, error) => {
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (status && status >= 400 && status < 500) return false;
        return failureCount < 2;
      },
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
    mutations: {
      retry: 0,
    },
  },
});
