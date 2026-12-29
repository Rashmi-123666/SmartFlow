import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import EventEmitter from 'node:events';
import { createRequestLogger } from '../../server/middleware/requestLogger.js';

function invokeLogger(middleware, { method = 'GET', originalUrl = '/api/test', statusCode = 200, headers = {}, body = {} } = {}) {
  const req = { method, originalUrl, url: originalUrl, headers, body, query: { secret: 'should-not-log' } };
  const res = new EventEmitter();
  res.statusCode = statusCode;
  let nextCalled = false;
  middleware(req, res, () => {
    nextCalled = true;
  });
  res.emit('finish');
  return { nextCalled };
}

describe('requestLogger middleware unit tests', () => {
  it('logs only allowlisted fields, strips query/hash, and maps severity levels', () => {
    const lines = [];
    const logger = createRequestLogger({ write: (line) => lines.push(line) });

    invokeLogger(logger, {
      method: 'POST',
      originalUrl: '/api/auth/login?token=SECRET_Q&email=hidden@test.local#frag',
      statusCode: 200,
      headers: { Authorization: 'Bearer SECRET_JWT', Cookie: 'sf_session=SECRET_COOKIE' },
      body: { password: 'SECRET_PASSWORD' },
    });
    invokeLogger(logger, { method: 'GET', originalUrl: '/api/missing', statusCode: 404 });
    invokeLogger(logger, { method: 'GET', originalUrl: '/api/boom', statusCode: 503 });

    assert.equal(lines.length, 3);
    const allowedKeys = ['durationMs', 'level', 'method', 'path', 'status', 'ts'];

    const [okEntry, warnEntry, errEntry] = lines.map((l) => JSON.parse(l));
    assert.deepEqual(Object.keys(okEntry).sort(), allowedKeys);
    assert.equal(okEntry.method, 'POST');
    assert.equal(okEntry.path, '/api/auth/login');
    assert.equal(okEntry.status, 200);
    assert.equal(okEntry.level, 'info');
    assert.equal(typeof okEntry.durationMs, 'number');

    assert.equal(warnEntry.level, 'warn');
    assert.equal(errEntry.level, 'error');

    for (const secret of ['SECRET_Q', 'hidden@test.local', 'frag', 'SECRET_JWT', 'SECRET_COOKIE', 'SECRET_PASSWORD', 'should-not-log']) {
      assert.equal(lines.join('\n').includes(secret), false, `leaked ${secret}`);
    }
  });

  it('skips non-API asset routes when apiOnly is enabled', () => {
    const lines = [];
    const logger = createRequestLogger({ write: (line) => lines.push(line), apiOnly: true });
    const res = invokeLogger(logger, { method: 'GET', originalUrl: '/assets/index.js', statusCode: 200 });
    assert.equal(res.nextCalled, true);
    assert.equal(lines.length, 0);
  });
});
