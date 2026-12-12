import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseInput,
  idSchema,
  moneySchema,
  emailSchema,
  passwordSchema,
  paginationSchema,
  orderStatusSchema,
  itemStatusSchema,
  paymentMethodSchema,
} from './validation.js';
import { AppError, isAppError } from './errors.js';

describe('parseInput', () => {
  it('returns parsed data for valid input', () => {
    assert.equal(parseInput(idSchema, '  abc  '), 'abc');
  });

  it('throws a 400 AppError with a readable message for invalid input', () => {
    try {
      parseInput(idSchema, '');
      assert.fail('expected parseInput to throw');
    } catch (error) {
      assert.ok(isAppError(error));
      const appError = error as AppError;
      assert.equal(appError.status, 400);
      assert.equal(appError.code, 'VALIDATION_ERROR');
      assert.match(appError.message, /is required/);
      assert.ok(appError.details);
    }
  });

  it('names the offending field in the message', () => {
    assert.throws(
      () => parseInput(paginationSchema, { page: 0 }),
      (error: unknown) => {
        assert.ok(isAppError(error));
        assert.match((error as AppError).message, /^page: /);
        return true;
      },
    );
  });

  it('honours a custom error code', () => {
    assert.throws(
      () => parseInput(idSchema, '', 'BAD_ID'),
      (error: unknown) => {
        assert.ok(isAppError(error));
        assert.equal((error as AppError).code, 'BAD_ID');
        return true;
      },
    );
  });
});

describe('idSchema', () => {
  it('trims and accepts non-empty identifiers', () => {
    assert.equal(idSchema.parse(' user-1 '), 'user-1');
  });

  it('rejects empty and over-long identifiers', () => {
    assert.equal(idSchema.safeParse('   ').success, false);
    assert.equal(idSchema.safeParse('a'.repeat(65)).success, false);
  });
});

describe('moneySchema', () => {
  it('accepts valid rupee amounts', () => {
    assert.equal(moneySchema.parse(0), 0);
    assert.equal(moneySchema.parse(199.5), 199.5);
    assert.equal(moneySchema.parse(10_000_000), 10_000_000);
  });

  it('rejects negative, non-finite and oversized values', () => {
    assert.equal(moneySchema.safeParse(-1).success, false);
    assert.equal(moneySchema.safeParse(Number.NaN).success, false);
    assert.equal(moneySchema.safeParse(10_000_001).success, false);
  });
});

describe('emailSchema', () => {
  it('normalises casing and whitespace', () => {
    assert.equal(emailSchema.parse('  User@Example.COM '), 'user@example.com');
  });

  it('rejects malformed addresses', () => {
    assert.equal(emailSchema.safeParse('not-an-email').success, false);
  });
});

describe('passwordSchema', () => {
  it('enforces the 8-character minimum and 128 maximum', () => {
    assert.equal(passwordSchema.safeParse('short').success, false);
    assert.equal(passwordSchema.safeParse('longenough').success, true);
    assert.equal(passwordSchema.safeParse('a'.repeat(129)).success, false);
  });
});

describe('paginationSchema', () => {
  it('applies defaults', () => {
    assert.deepEqual(paginationSchema.parse({}), { page: 1, limit: 50 });
  });

  it('coerces numeric strings', () => {
    assert.deepEqual(paginationSchema.parse({ page: '3', limit: '10' }), {
      page: 3,
      limit: 10,
    });
  });

  it('clamps to the allowed range', () => {
    assert.equal(paginationSchema.safeParse({ limit: 201 }).success, false);
    assert.equal(paginationSchema.safeParse({ page: 0 }).success, false);
  });
});

describe('enum schemas', () => {
  it('accepts known order statuses only', () => {
    assert.equal(orderStatusSchema.parse('PAYMENT_PENDING'), 'PAYMENT_PENDING');
    assert.equal(orderStatusSchema.safeParse('WHATEVER').success, false);
  });

  it('accepts known item statuses only', () => {
    assert.equal(itemStatusSchema.parse('COOKING'), 'COOKING');
    assert.equal(itemStatusSchema.safeParse('PAID').success, false);
  });

  it('accepts known payment methods only', () => {
    assert.equal(paymentMethodSchema.parse('UPI'), 'UPI');
    assert.equal(paymentMethodSchema.safeParse('BITCOIN').success, false);
  });
});
