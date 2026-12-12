import jwt, { type SignOptions } from 'jsonwebtoken';

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'dev-access-secret';
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret';
// Kept separate so an SSE ticket can never be replayed as an access token (and
// vice versa) even if both end up signed with the same fallback value.
const SSE_SECRET =
  process.env.JWT_SSE_SECRET || process.env.JWT_ACCESS_SECRET || 'dev-access-secret';
const ACCESS_EXPIRES = (process.env.JWT_ACCESS_EXPIRES_IN || '15m') as SignOptions['expiresIn'];
const REFRESH_EXPIRES = (process.env.JWT_REFRESH_EXPIRES_IN || '7d') as SignOptions['expiresIn'];
const SSE_TICKET_EXPIRES = '60s';

export interface TokenPayload {
  userId: string;
  role: string;
  email: string;
}

export function signAccess(payload: TokenPayload): string {
  return jwt.sign(payload, ACCESS_SECRET, { expiresIn: ACCESS_EXPIRES });
}

export function signRefresh(payload: TokenPayload): string {
  return jwt.sign(payload, REFRESH_SECRET, { expiresIn: REFRESH_EXPIRES });
}

export function verifyAccessToken(token: string): TokenPayload {
  return jwt.verify(token, ACCESS_SECRET) as TokenPayload;
}

export function verifyRefreshToken(token: string): TokenPayload {
  return jwt.verify(token, REFRESH_SECRET) as TokenPayload;
}

export function signInviteToken(payload: { email: string; role: string }): string {
  return jwt.sign(payload, ACCESS_SECRET, { expiresIn: '72h' });
}

export function verifyInviteToken(token: string): { email: string; role: string } {
  return jwt.verify(token, ACCESS_SECRET) as { email: string; role: string };
}

interface SseTicketPayload {
  userId: string;
  purpose: 'sse';
}

/**
 * A short-lived ticket for the EventSource URL. The native EventSource API
 * cannot send an Authorization header, so the long-lived access token used to
 * be appended to the URL and ended up in proxy/access logs. A ticket is valid
 * for 60 seconds, only works for the SSE endpoint, and is fetched fresh on
 * every (re)connect.
 */
export function signSseTicket(userId: string): string {
  return jwt.sign({ userId, purpose: 'sse' } satisfies SseTicketPayload, SSE_SECRET, {
    expiresIn: SSE_TICKET_EXPIRES,
  });
}

export function verifySseTicket(token: string): SseTicketPayload {
  const payload = jwt.verify(token, SSE_SECRET) as SseTicketPayload;
  if (payload.purpose !== 'sse') throw new Error('Invalid ticket purpose');
  return payload;
}
