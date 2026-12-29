import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startIsolatedTestServer } from '../helpers/testApp.js';

describe('CRM API CRUD, validation & atomic conversion integration tests', () => {
  let env;
  let owner;

  before(async () => {
    env = await startIsolatedTestServer({ prefix: 'smartflow-crm' });
    owner = await env.registerUser({
      fullName: 'CRM Owner',
      companyName: 'CRM Studio',
      email: 'crm-owner@example.test',
      seedSampleData: false,
    });
  });

  after(async () => {
    await env.close();
  });

  it('performs full Customers CRUD with search, status filtering, and strict 400 validation', async () => {
    const badStatus = await env.request('/api/customers', {
      method: 'POST',
      token: owner.token,
      body: { name: 'Bad', email: 'bad@example.test', company: 'Bad Co', status: 'Bogus' },
    });
    assert.equal(badStatus.status, 400);

    const badFilter = await env.request('/api/customers?status=Bogus', { token: owner.token });
    assert.equal(badFilter.status, 400);

    const badId = await env.request('/api/customers/not-an-id', {
      method: 'PUT',
      token: owner.token,
      body: { name: 'X', email: 'x@example.test', company: 'X Co' },
    });
    assert.equal(badId.status, 400);

    const created = await env.request('/api/customers', {
      method: 'POST',
      token: owner.token,
      body: {
        name: 'Maya Lin',
        email: 'maya@lin.example',
        phone: '+1-555-0101',
        company: 'Lin Logistics',
        location: 'Seattle',
        status: 'Active',
        notes: 'Priority account',
      },
    });
    assert.equal(created.status, 201);
    const id = created.json.customer.id;

    const list = await env.request('/api/customers?status=Active&search=seattle', { token: owner.token });
    assert.equal(list.status, 200);
    assert.equal(list.json.customers.length, 1);
    assert.equal(list.json.customers[0].id, id);

    const updated = await env.request(`/api/customers/${id}`, {
      method: 'PUT',
      token: owner.token,
      body: {
        name: 'Maya Lin',
        email: 'maya@lin.example',
        phone: '+1-555-0102',
        company: 'Lin Logistics',
        location: 'Portland',
        status: 'Onboarding',
        notes: 'Updated note',
      },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.customer.status, 'Onboarding');
    assert.equal(updated.json.customer.location, 'Portland');

    const del = await env.request(`/api/customers/${id}`, { method: 'DELETE', token: owner.token });
    assert.equal(del.status, 200);
    assert.equal(del.json.ok, true);

    const delAgain = await env.request(`/api/customers/${id}`, { method: 'DELETE', token: owner.token });
    assert.equal(delAgain.status, 404);
  });

  it('performs Leads CRUD, rejects invalid enums/values, and prevents duplicate customers under concurrent conversion', async () => {
    const badLead = await env.request('/api/leads', {
      method: 'POST',
      token: owner.token,
      body: { name: 'L', company: 'C', email: 'l@example.test', source: 'UnknownSource', value: 100 },
    });
    assert.equal(badLead.status, 400);

    const negLead = await env.request('/api/leads', {
      method: 'POST',
      token: owner.token,
      body: { name: 'L', company: 'C', email: 'l@example.test', source: 'Website Form', value: -25 },
    });
    assert.equal(negLead.status, 400);

    const created = await env.request('/api/leads', {
      method: 'POST',
      token: owner.token,
      body: {
        name: 'Race Prospect',
        company: 'Race Dynamics',
        email: 'race-prospect@example.test',
        source: 'Referral',
        value: 8500,
        status: 'Interested',
      },
    });
    assert.equal(created.status, 201);
    const leadId = created.json.lead.id;

    // Concurrent conversion must produce strictly one 200 and one 409 with only one customer row
    const [r1, r2] = await Promise.all([
      env.request(`/api/leads/${leadId}/convert`, { method: 'POST', token: owner.token }),
      env.request(`/api/leads/${leadId}/convert`, { method: 'POST', token: owner.token }),
    ]);
    assert.deepEqual([r1.status, r2.status].sort((a, b) => a - b), [200, 409]);

    const customers = await env.db.query(
      'SELECT id FROM customers WHERE workspace_id = ? AND email = ?',
      [owner.user.workspaceId, 'race-prospect@example.test']
    );
    assert.equal(customers.length, 1);

    const delLead = await env.request(`/api/leads/${leadId}`, { method: 'DELETE', token: owner.token });
    assert.equal(delLead.status, 200);
  });

  it('performs Deals CRUD, enforces stage/value validation, and logs workspace-currency activity subtitles', async () => {
    const wsUpdate = await env.request('/api/settings/business', {
      method: 'PUT',
      token: owner.token,
      body: { name: 'CRM Studio', currency: 'INR', timezone: 'Asia/Kolkata' },
    });
    assert.equal(wsUpdate.status, 200);

    const badStage = await env.request('/api/deals', {
      method: 'POST',
      token: owner.token,
      body: { customer: 'X', company: 'X Co', value: 1000, stage: 'BogusStage' },
    });
    assert.equal(badStage.status, 400);

    const created = await env.request('/api/deals', {
      method: 'POST',
      token: owner.token,
      body: { customer: 'Arjun Mehta', company: 'Bharat Ventures', value: 50000, stage: 'Proposal Sent' },
    });
    assert.equal(created.status, 201);
    const dealId = created.json.deal.id;

    const moved = await env.request(`/api/deals/${dealId}/stage`, {
      method: 'PATCH',
      token: owner.token,
      body: { stage: 'Won' },
    });
    assert.equal(moved.status, 200);
    assert.equal(moved.json.deal.stage, 'Won');

    const acts = await env.request('/api/activities', { token: owner.token });
    assert.equal(acts.status, 200);
    const dealActs = acts.json.activities.filter((a) => a.title.includes('Bharat Ventures'));
    assert.equal(dealActs.length, 2);
    for (const act of dealActs) {
      assert.match(act.subtitle, /₹/);
      assert.equal(act.subtitle.includes('$'), false);
    }

    const del = await env.request(`/api/deals/${dealId}`, { method: 'DELETE', token: owner.token });
    assert.equal(del.status, 200);
  });

  it('performs Follow-ups CRUD, toggle, and strict category validation', async () => {
    const badCat = await env.request('/api/follow-ups', {
      method: 'POST',
      token: owner.token,
      body: { title: 'Task', contact: 'Alice', datetime: 'Tomorrow', category: 'invalid' },
    });
    assert.equal(badCat.status, 400);

    const created = await env.request('/api/follow-ups', {
      method: 'POST',
      token: owner.token,
      body: {
        title: 'Send revised quote',
        contact: 'Maya Lin · Lin Logistics',
        datetime: 'Tomorrow, 10:00 AM',
        category: 'upcoming',
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.followUp.completed, false);
    const id = created.json.followUp.id;

    const toggled = await env.request(`/api/follow-ups/${id}/toggle`, {
      method: 'PATCH',
      token: owner.token,
      body: {},
    });
    assert.equal(toggled.status, 200);
    assert.equal(toggled.json.followUp.completed, true);

    const list = await env.request('/api/follow-ups', { token: owner.token });
    assert.equal(list.status, 200);
    assert.ok(list.json.followUps.some((f) => f.id === id && f.completed === true));

    const del = await env.request(`/api/follow-ups/${id}`, { method: 'DELETE', token: owner.token });
    assert.equal(del.status, 200);
  });
});
