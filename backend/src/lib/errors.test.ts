import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AppError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  unprocessable,
  isAppError,
  toAppError,
} from './errors.js';

describe('AppError', () => {
  it('records status, code and defaults expose based on status', () => {
    const clientError = new AppError(400, 'bad');
    assert.equal(clientError.status, 400);
    assert.equal(clientError.code, 'APP_ERROR');
    assert.equal(clientError.expose, true);

    const serverError = new AppError(500, 'oops');
    assert.equal(serverError.expose, false);
  });

  it('stores details and an explicit expose flag', () => {
    const error = new AppError(400, 'bad', 'BAD', {
      details: { field: 'email' },
      expose: false,
    });
    assert.deepEqual(error.details, { field: 'email' });
    assert.equal(error.expose, false);
  });

  it('is recognised by isAppError', () => {
    assert.equal(isAppError(new AppError(400, 'bad')), true);
    assert.equal(isAppError(new Error('bad')), false);
    assert.equal(isAppError(null), false);
  });
});

describe('error factories', () => {
  it('build the expected status codes', () => {
    assert.equal(badRequest('x').status, 400);
    assert.equal(unauthorized().status, 401);
    assert.equal(forbidden().status, 403);
    assert.equal(notFound().status, 404);
    assert.equal(conflict('x').status, 409);
    assert.equal(unprocessable('x').status, 422);
  });

  it('carry the expected default codes and messages', () => {
    assert.equal(badRequest('x').code, 'VALIDATION_ERROR');
    assert.equal(unauthorized().code, 'UNAUTHORIZED');
    assert.equal(forbidden().code, 'FORBIDDEN');
    assert.equal(notFound().code, 'NOT_FOUND');
    assert.equal(conflict('x').code, 'CONFLICT');
    assert.equal(unprocessable('x').code, 'UNPROCESSABLE');
  });
});

describe('toAppError', () => {
  it('passes AppError instances through unchanged', () => {
    const original = new AppError(418, 'teapot', 'TEAPOT');
    assert.equal(toAppError(original), original);
  });

  it('maps Prisma unique-constraint failures to 409', () => {
    const error = toAppError({ code: 'P2002', message: 'unique' });
    assert.equal(error.status, 409);
    assert.equal(error.code, 'CONFLICT');
  });

  it('maps missing records to 404', () => {
    const error = toAppError({ code: 'P2025' });
    assert.equal(error.status, 404);
    assert.equal(error.code, 'NOT_FOUND');
  });

  it('maps schema drift to a non-exposed 503', () => {
    const error = toAppError({ code: 'P2022' });
    assert.equal(error.status, 503);
    assert.equal(error.code, 'DB_SCHEMA_MISMATCH');
    assert.equal(error.expose, false);
  });

  it('maps JWT failures to 401', () => {
    assert.equal(toAppError({ name: 'TokenExpiredError' }).code, 'TOKEN_EXPIRED');
    assert.equal(toAppError({ name: 'JsonWebTokenError' }).code, 'UNAUTHORIZED');
  });

  it('falls back to a generic, hidden 500', () => {
    const error = toAppError(new Error('secret internals'));
    assert.equal(error.status, 500);
    assert.equal(error.expose, false);
  });
});
