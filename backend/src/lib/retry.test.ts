import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from './errors.js';
import { isTransientConnectionError, withRetry } from './retry.js';

describe('isTransientConnectionError', () => {
  it('recognises transient Prisma connection codes', () => {
    for (const code of ['P1001', 'P1002', 'P1008', 'P1017']) {
      assert.equal(isTransientConnectionError({ code }), true);
    }
    assert.equal(
      isTransientConnectionError({ message: "Can't reach database server at db.prisma.io:5432" }),
      true,
    );
  });

  it('ignores unrelated and application errors', () => {
    assert.equal(isTransientConnectionError(new Error('boom')), false);
    assert.equal(isTransientConnectionError(null), false);
    assert.equal(isTransientConnectionError({ code: 'P2002' }), false);
  });
});

describe('withRetry', () => {
  it('returns the first success without retrying', async () => {
    let calls = 0;
    const value = await withRetry(
      async () => {
        calls += 1;
        return 'ok';
      },
      { attempts: 3, delayMs: 0 },
    );
    assert.equal(value, 'ok');
    assert.equal(calls, 1);
  });

  it('retries transient failures until one succeeds', async () => {
    let calls = 0;
    const value = await withRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw { code: 'P1001' };
        return 'ok';
      },
      { attempts: 3, delayMs: 0 },
    );
    assert.equal(value, 'ok');
    assert.equal(calls, 3);
  });

  it('throws the last error after all attempts are exhausted', async () => {
    let calls = 0;
    await assert.rejects(
      () =>
        withRetry(
          async () => {
            calls += 1;
            throw { code: 'P1001' };
          },
          { attempts: 2, delayMs: 0 },
        ),
      (error: unknown) => (error as { code?: string }).code === 'P1001',
    );
    assert.equal(calls, 2);
  });

  it('never retries an application error', async () => {
    let calls = 0;
    await assert.rejects(
      () =>
        withRetry(
          async () => {
            calls += 1;
            throw new AppError(409, 'No active POS session', 'SESSION_EXPIRED');
          },
          { attempts: 3, delayMs: 0 },
        ),
      /No active POS session/,
    );
    assert.equal(calls, 1);
  });

  it('does not retry errors rejected by a custom predicate', async () => {
    let calls = 0;
    await assert.rejects(
      () =>
        withRetry(
          async () => {
            calls += 1;
            throw new Error('nope');
          },
          { attempts: 3, delayMs: 0 },
        ),
      /nope/,
    );
    assert.equal(calls, 1);
  });
});
