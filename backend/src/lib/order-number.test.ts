import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateOrderNumber,
  isOrderNumberConflictError,
  withUniqueOrderNumber,
} from './order-number.js';

const conflictError = () => ({ code: 'P2002', meta: { target: ['orderNumber'] } });

describe('generateOrderNumber', () => {
  it('embeds the UTC date and time of the supplied clock', () => {
    const now = new Date('2026-03-04T05:06:07.089Z');
    const value = generateOrderNumber(now);
    assert.match(value, /^ORD-\d{8}-\d{9}-[0-9A-Z]{4}$/);
    assert.ok(value.startsWith('ORD-20260304-050607089-'), value);
  });

  it('produces a different suffix across calls', () => {
    const now = new Date('2026-03-04T05:06:07.089Z');
    const seen = new Set(Array.from({ length: 50 }, () => generateOrderNumber(now)));
    assert.ok(seen.size > 1);
  });

  it('uses the ORD prefix', () => {
    assert.ok(generateOrderNumber().startsWith('ORD-'));
  });
});

describe('isOrderNumberConflictError', () => {
  it('detects a Prisma P2002 on orderNumber', () => {
    assert.equal(isOrderNumberConflictError(conflictError()), true);
  });

  it('ignores conflicts on other unique fields', () => {
    assert.equal(
      isOrderNumberConflictError({ code: 'P2002', meta: { target: ['email'] } }),
      false,
    );
  });

  it('returns false for non-conflict errors and junk input', () => {
    assert.equal(isOrderNumberConflictError(new Error('boom')), false);
    assert.equal(isOrderNumberConflictError({ code: 'P2002' }), false);
    assert.equal(isOrderNumberConflictError(null), false);
    assert.equal(isOrderNumberConflictError(undefined), false);
    assert.equal(isOrderNumberConflictError('P2002'), false);
  });
});

describe('withUniqueOrderNumber', () => {
  it('returns the created record on the first try', async () => {
    let attempts = 0;
    const result = await withUniqueOrderNumber(async (orderNumber) => {
      attempts += 1;
      assert.match(orderNumber, /^ORD-/);
      return { id: 'order-1' };
    });
    assert.deepEqual(result, { id: 'order-1' });
    assert.equal(attempts, 1);
  });

  it('retries after order-number conflicts until it succeeds', async () => {
    let attempts = 0;
    const result = await withUniqueOrderNumber(async () => {
      attempts += 1;
      if (attempts < 3) throw conflictError();
      return 'ok';
    });
    assert.equal(result, 'ok');
    assert.equal(attempts, 3);
  });

  it('rethrows non-conflict errors immediately', async () => {
    let attempts = 0;
    await assert.rejects(
      () =>
        withUniqueOrderNumber(async () => {
          attempts += 1;
          throw new Error('database down');
        }),
      /database down/,
    );
    assert.equal(attempts, 1);
  });

  it('gives up after repeated conflicts', async () => {
    let attempts = 0;
    await assert.rejects(
      () =>
        withUniqueOrderNumber(async () => {
          attempts += 1;
          throw conflictError();
        }),
      (error: unknown) => {
        assert.equal(isOrderNumberConflictError(error), true);
        return true;
      },
    );
    assert.equal(attempts, 6);
  });
});
