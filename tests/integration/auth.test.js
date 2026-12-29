import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startIsolatedTestServer } from '../helpers/testApp.js';

describe('auth & HTTP security integration tests', () => {
  let env;

  before(async () => {
    env = await startIsolatedTestServer({ prefix: 'smartflow-auth' });
  });

  after(async () => {
    await env.close();
  });

  it('registers empty workspace when seedSampleData is false and seeded workspace when true', async () => {
    const emptyUser = await env.registerUser({
      fullName: 'Empty Owner',
      companyName: 'Empty Co',
      email: 'empty-auth@example.test',
      seedSampleData: false,
    });
    const custEmpty = await env.request('/api/customers', { token: emptyUser.token });
    const leadsEmpty = await env.request('/api/leads', { token: emptyUser.token });
    const dealsEmpty = await env.request('/api/deals', { token: emptyUser.token });
    assert.equal(custEmpty.json.customers.length, 0);
    assert.equal(leadsEmpty.json.leads.length, 0);
    assert.equal(dealsEmpty.json.deals.length, 0);

    const seededUser = await env.registerUser({
      fullName: 'Seed Owner',
      companyName: 'Seed Co',
      email: 'seed-auth@example.test',
      seedSampleData: true,
    });
    const custSeed = await env.request('/api/customers', { token: seededUser.token });
    assert.ok(custSeed.json.customers.length > 0);
  });

  it('rejects duplicate email registration with 409 and weak/overlong passwords with 400', async () => {
    const dup = await env.request('/api/auth/register', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '192.0.2.10' },
      body: {
        fullName: 'Dup User',
        companyName: 'Dup Co',
        email: 'empty-auth@example.test',
        password: 'ValidPassword123!',
      },
    });
    assert.equal(dup.status, 409);

    const weak = await env.request('/api/auth/register', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '192.0.2.11' },
      body: {
        fullName: 'Weak User',
        companyName: 'Weak Co',
        email: 'weak-auth@example.test',
        password: 'short',
      },
    });
    assert.equal(weak.status, 400);

    const overlong = await env.request('/api/auth/register', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '192.0.2.12' },
      body: {
        fullName: 'Long User',
        companyName: 'Long Co',
        email: 'long-auth@example.test',
        password: 'P'.repeat(73),
      },
    });
    assert.equal(overlong.status, 400);
  });

  it('logs in, accesses /api/auth/me, and revokes Bearer JWT immediately on logout', async () => {
    const created = await env.registerUser({
      email: 'session-auth@example.test',
      password: 'SessionPassword123!',
    });

    const badLogin = await env.request('/api/auth/login', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '192.0.2.20' },
      body: { email: created.email, password: 'WrongPassword123!' },
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await env.request('/api/auth/login', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '192.0.2.21' },
      body: { email: created.email, password: created.password },
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.json.token);

    const meBefore = await env.request('/api/auth/me', { token: loginRes.json.token });
    assert.equal(meBefore.status, 200);
    assert.equal(meBefore.json.user.email, created.email);

    const logoutRes = await env.request('/api/auth/logout', {
      method: 'POST',
      token: loginRes.json.token,
    });
    assert.equal(logoutRes.status, 200);

    const meAfter = await env.request('/api/auth/me', { token: loginRes.json.token });
    assert.equal(meAfter.status, 401);
  });

  it('rotates token_version on password change, invalidating old JWT while keeping new token valid', async () => {
    const created = await env.registerUser({
      email: 'rotate-auth@example.test',
      password: 'OldPassword123!',
    });

    const changeRes = await env.request('/api/settings/password', {
      method: 'PUT',
      token: created.token,
      body: {
        currentPassword: 'OldPassword123!',
        newPassword: 'NewPassword456!',
      },
    });
    assert.equal(changeRes.status, 200);
    assert.ok(changeRes.json.token);

    const oldMe = await env.request('/api/auth/me', { token: created.token });
    assert.equal(oldMe.status, 401);

    const newMe = await env.request('/api/auth/me', { token: changeRes.json.token });
    assert.equal(newMe.status, 200);
  });

  it('returns honest 501 for forgot-password', async () => {
    const res = await env.request('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '192.0.2.30' },
      body: { email: 'forgot@example.test' },
    });
    assert.equal(res.status, 501);
  });

  it('enforces login rate limiting with 429 and Retry-After header', async () => {
    let lastRes = null;
    for (let i = 0; i < 11; i++) {
      lastRes = await env.request('/api/auth/login', {
        method: 'POST',
        headers: { 'X-Forwarded-For': '192.0.2.99' },
        body: { email: 'nobody@example.test', password: 'WrongPassword1!' },
      });
    }
    assert.equal(lastRes.status, 429);
    assert.ok(Number(lastRes.headers.get('retry-after')) >= 1);
  });

  it('returns 400 on malformed JSON, 413 on oversized JSON, 404 on unknown unauthenticated /api/*, and sets security headers', async () => {
    const malformed = await env.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '192.0.2.40' },
      body: '{invalid-json',
    });
    assert.equal(malformed.status, 400);
    assert.match(malformed.json.error, /Invalid JSON/i);

    const oversized = await env.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '192.0.2.41' },
      body: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(1_200_000) }),
    });
    assert.equal(oversized.status, 413);

    const notFound = await env.request('/api/no-such-route', {
      headers: { 'X-Forwarded-Proto': 'https' },
    });
    assert.equal(notFound.status, 404);
    assert.equal(notFound.headers.get('x-powered-by'), null);
    assert.equal(notFound.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(notFound.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.match(notFound.headers.get('strict-transport-security') || '', /max-age=31536000/);
  });

  it('returns minimal /api/health payload with tablesReady and indexesReady counts only', async () => {
    const res = await env.request('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.schemaReady, true);
    assert.equal(res.json.tablesReady, '8/8');
    assert.equal(res.json.indexesReady, '9/9');
    assert.equal('tablesFound' in res.json, false);
    assert.equal('missingTables' in res.json, false);
  });
});
