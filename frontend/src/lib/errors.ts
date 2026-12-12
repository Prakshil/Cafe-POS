import axios from 'axios';

/**
 * Turn an unknown thrown value into a human-readable message.
 *
 * API errors (`{ error, code }`) take precedence, then Axios/`Error` messages,
 * and finally the caller-supplied fallback. This keeps `catch` blocks typed as
 * `unknown` without losing the server's message.
 */
export function getErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const payload = error.response?.data as { error?: unknown } | undefined;
    if (payload && typeof payload.error === 'string' && payload.error.trim()) {
      return payload.error;
    }
    if (error.message) return error.message;
    return fallback;
  }

  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error.trim()) return error;

  return fallback;
}
