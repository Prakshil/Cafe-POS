import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  signAccess,
  signRefresh,
  signInviteToken,
  signSseTicket,
  verifyAccessToken,
  verifyRefreshToken,
  verifyInviteToken,
  verifySseTicket,
} from './jwt.js';

const payload = {
  userId: 'user-1',
  role: 'WAITER',
  email: 'waiter@cafepos.local',
};

describe('access tokens', () => {
  it('round-trip the payload', () => {
    const token = signAccess(payload);
    const decoded = verifyAccessToken(token);
    assert.equal(decoded.userId, payload.userId);
    assert.equal(decoded.role, payload.role);
    assert.equal(decoded.email, payload.email);
  });

  it('reject tokens signed with the refresh secret', () => {
    assert.throws(() => verifyAccessToken(signRefresh(payload)));
  });

  it('reject tampered tokens', () => {
    const token = signAccess(payload);
    assert.throws(() => verifyAccessToken(`${token}tampered`));
  });
});

describe('refresh tokens', () => {
  it('round-trip the payload', () => {
    const decoded = verifyRefreshToken(signRefresh(payload));
    assert.equal(decoded.userId, payload.userId);
  });

  it('reject access tokens', () => {
    assert.throws(() => verifyRefreshToken(signAccess(payload)));
  });
});

describe('invite tokens', () => {
  it('round-trip email and role', () => {
    const decoded = verifyInviteToken(signInviteToken({ email: 'new@cafepos.local', role: 'CASHIER' }));
    assert.equal(decoded.email, 'new@cafepos.local');
    assert.equal(decoded.role, 'CASHIER');
  });
});

describe('SSE tickets', () => {
  it('carry the user id and a purpose marker', () => {
    const decoded = verifySseTicket(signSseTicket('user-1'));
    assert.equal(decoded.userId, 'user-1');
    assert.equal(decoded.purpose, 'sse');
  });

  it('reject tokens whose purpose is not sse', () => {
    assert.throws(() => verifySseTicket(signAccess(payload)), /Invalid ticket purpose/);
  });
});
