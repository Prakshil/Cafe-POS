import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  roundMoney,
  toPaise,
  fromPaise,
  sumMoney,
  percentOf,
  calculateTax,
} from './money.js';

describe('roundMoney', () => {
  it('rounds to two decimal places', () => {
    assert.equal(roundMoney(1.005), 1.01);
    assert.equal(roundMoney(123.456), 123.46);
    assert.equal(roundMoney(2.344), 2.34);
  });

  it('leaves already-rounded values untouched', () => {
    assert.equal(roundMoney(10), 10);
    assert.equal(roundMoney(10.5), 10.5);
    assert.equal(roundMoney(10.55), 10.55);
  });

  it('collapses floating-point drift', () => {
    assert.equal(roundMoney(0.1 + 0.2), 0.3);
    assert.equal(roundMoney(123.00000000000001), 123);
  });

  it('returns 0 for non-finite input', () => {
    assert.equal(roundMoney(Number.NaN), 0);
    assert.equal(roundMoney(Number.POSITIVE_INFINITY), 0);
    assert.equal(roundMoney(Number.NEGATIVE_INFINITY), 0);
  });
});

describe('toPaise / fromPaise', () => {
  it('converts rupees to integer paise', () => {
    assert.equal(toPaise(1), 100);
    assert.equal(toPaise(12.34), 1234);
    assert.equal(toPaise(0.1 + 0.2), 30);
  });

  it('converts paise back to rounded rupees', () => {
    assert.equal(fromPaise(100), 1);
    assert.equal(fromPaise(1234), 12.34);
    assert.equal(fromPaise(1), 0.01);
  });

  it('round-trips whole-paise amounts', () => {
    for (const rupees of [0, 1, 9.99, 42.5, 1234.56]) {
      assert.equal(fromPaise(toPaise(rupees)), rupees);
    }
  });
});

describe('sumMoney', () => {
  it('sums and rounds the result', () => {
    assert.equal(sumMoney([0.1, 0.2]), 0.3);
    assert.equal(sumMoney([10, 20, 30]), 60);
  });

  it('ignores non-finite values', () => {
    assert.equal(sumMoney([10, Number.NaN, 5, Number.POSITIVE_INFINITY]), 15);
  });

  it('returns 0 for an empty list', () => {
    assert.equal(sumMoney([]), 0);
  });
});

describe('percentOf', () => {
  it('computes and rounds a percentage', () => {
    assert.equal(percentOf(200, 10), 20);
    assert.equal(percentOf(99.99, 5), 5);
    assert.equal(percentOf(100, 2.5), 2.5);
  });

  it('handles zero percent', () => {
    assert.equal(percentOf(500, 0), 0);
  });
});

describe('calculateTax', () => {
  it('computes tax from a percentage', () => {
    assert.equal(calculateTax(100, 5), 5);
    assert.equal(calculateTax(250, 12), 30);
  });

  it('applies a zero rate when the percent is not finite', () => {
    assert.equal(calculateTax(100, Number.NaN), 0);
    assert.equal(calculateTax(100, Number.POSITIVE_INFINITY), 0);
  });

  it('rounds tax to paise', () => {
    assert.equal(calculateTax(33.33, 5), 1.67);
  });
});
