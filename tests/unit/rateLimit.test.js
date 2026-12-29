import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from '../../server/middleware/rateLimit.js';

function runLimiter(mw, ip) {
  const req = { ip };
  const headers = {};
  let status = 200;
  let jsonBody = null;
  let allowed = false;
  const res = {
    set(k, v) {
      headers[k.toLowerCase()] = v;
    },
    status(code) {
      status = code;
      return res;
    },
    json(body) {
      jsonBody = body;
      return res;
    },
  };
  mw(req, res, () => {
    allowed = true;
  });
  return { allowed, status, headers, jsonBody };
}

describe('rateLimit middleware unit tests', () => {
  it('enforces max requests per key and sets Retry-After on 429', () => {
    const mw = createRateLimiter({ name: 'unit-test', windowMs: 60_000, max: 2, message: 'Slow down.' });

    assert.equal(runLimiter(mw, '10.0.0.1').allowed, true);
    assert.equal(runLimiter(mw, '10.0.0.1').allowed, true);
    const blocked = runLimiter(mw, '10.0.0.1');
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.status, 429);
    assert.equal(blocked.jsonBody.error, 'Slow down.');
    assert.ok(Number(blocked.headers['retry-after']) >= 1);

    // Distinct key remains unaffected
    assert.equal(runLimiter(mw, '10.0.0.2').allowed, true);
  });

  it('allows requests again after the sliding window expires', async () => {
    const mw = createRateLimiter({ name: 'expiry-test', windowMs: 40, max: 1 });
    assert.equal(runLimiter(mw, '10.0.0.3').allowed, true);
    assert.equal(runLimiter(mw, '10.0.0.3').status, 429);
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(runLimiter(mw, '10.0.0.3').allowed, true);
  });
});
