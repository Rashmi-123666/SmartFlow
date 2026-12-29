import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startIsolatedTestServer } from '../helpers/testApp.js';

describe('AI endpoint integration tests (unconfigured Gemini)', () => {
  let env;
  let owner;

  before(async () => {
    env = await startIsolatedTestServer({ prefix: 'smartflow-ai' });
    owner = await env.registerUser({
      email: 'ai-owner@example.test',
      seedSampleData: false,
    });
  });

  after(async () => {
    await env.close();
  });

  it('requires authentication on AI status and assist endpoints', async () => {
    const statusRes = await env.request('/api/ai/status');
    assert.equal(statusRes.status, 401);

    const assistRes = await env.request('/api/ai/assist', {
      method: 'POST',
      body: { message: 'Summarize my pipeline' },
    });
    assert.equal(assistRes.status, 401);
  });

  it('reports configured: false when GEMINI_API_KEY is unset', async () => {
    const res = await env.request('/api/ai/status', { token: owner.token });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { configured: false });
  });

  it('validates prompt payload with 400 and returns 503 when Gemini is not configured', async () => {
    const nonString = await env.request('/api/ai/assist', {
      method: 'POST',
      token: owner.token,
      body: { message: 12345 },
    });
    assert.equal(nonString.status, 400);

    const empty = await env.request('/api/ai/assist', {
      method: 'POST',
      token: owner.token,
      body: { message: '   ' },
    });
    assert.equal(empty.status, 400);

    const tooLong = await env.request('/api/ai/assist', {
      method: 'POST',
      token: owner.token,
      body: { message: 'a'.repeat(2001) },
    });
    assert.equal(tooLong.status, 400);

    const unconfigured = await env.request('/api/ai/assist', {
      method: 'POST',
      token: owner.token,
      body: { message: 'Summarize my active deals' },
    });
    assert.equal(unconfigured.status, 503);
    assert.match(unconfigured.json.error, /GEMINI_API_KEY/i);
  });
});
