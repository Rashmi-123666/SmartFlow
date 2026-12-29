import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startIsolatedTestServer } from '../helpers/testApp.js';

describe('strict multi-tenant workspace isolation integration tests', () => {
  let env;
  let wsA;
  let wsB;
  let recordsA;

  before(async () => {
    env = await startIsolatedTestServer({ prefix: 'smartflow-isolation' });
    wsA = await env.registerUser({
      fullName: 'Alice Owner',
      companyName: 'Workspace Alpha',
      email: 'alice-iso@example.test',
      seedSampleData: false,
    });
    wsB = await env.registerUser({
      fullName: 'Bob Owner',
      companyName: 'Workspace Beta',
      email: 'bob-iso@example.test',
      seedSampleData: false,
    });

    const customer = await env.request('/api/customers', {
      method: 'POST',
      token: wsA.token,
      body: { name: 'Alpha Secret Client', email: 'secret-client@alpha.test', company: 'Alpha Corp', status: 'Active' },
    });
    const lead = await env.request('/api/leads', {
      method: 'POST',
      token: wsA.token,
      body: { name: 'Alpha Lead', company: 'Alpha Lead Co', email: 'alpha-lead@alpha.test', source: 'LinkedIn', value: 15000, status: 'Interested' },
    });
    const deal = await env.request('/api/deals', {
      method: 'POST',
      token: wsA.token,
      body: { customer: 'Alpha Secret Client', company: 'Alpha Corp', value: 99000, stage: 'Won' },
    });
    const followUp = await env.request('/api/follow-ups', {
      method: 'POST',
      token: wsA.token,
      body: { title: 'Confidential call', contact: 'Alpha Corp', datetime: 'Today 4 PM', category: 'today' },
    });

    recordsA = {
      customerId: customer.json.customer.id,
      leadId: lead.json.lead.id,
      dealId: deal.json.deal.id,
      followUpId: followUp.json.followUp.id,
    };
  });

  after(async () => {
    await env.close();
  });

  it('prevents Workspace B from reading any Workspace A records or analytics', async () => {
    const custB = await env.request('/api/customers', { token: wsB.token });
    const leadsB = await env.request('/api/leads', { token: wsB.token });
    const dealsB = await env.request('/api/deals', { token: wsB.token });
    const fuB = await env.request('/api/follow-ups', { token: wsB.token });
    const actsB = await env.request('/api/activities', { token: wsB.token });
    const dashB = await env.request('/api/dashboard', { token: wsB.token });
    const repB = await env.request('/api/reports?range=6m', { token: wsB.token });

    assert.equal(custB.json.customers.length, 0);
    assert.equal(leadsB.json.leads.length, 0);
    assert.equal(dealsB.json.deals.length, 0);
    assert.equal(fuB.json.followUps.length, 0);
    assert.equal(actsB.json.activities.length, 0);
    assert.equal(dashB.json.kpis.totalCustomers, 0);
    assert.equal(dashB.json.kpis.monthlyRevenue, 0);
    assert.equal(dashB.json.kpis.totalLeads, 0);
    assert.equal(repB.json.summary.totalRevenue, 0);
    assert.equal(repB.json.summary.totalLeads, 0);
  });

  it('blocks all cross-workspace mutation attempts with 404 and preserves Workspace A data intact', async () => {
    const attempts = [
      env.request(`/api/customers/${recordsA.customerId}`, {
        method: 'PUT',
        token: wsB.token,
        body: { name: 'Hacked', email: 'hacked@beta.test', company: 'Beta', status: 'Inactive' },
      }),
      env.request(`/api/customers/${recordsA.customerId}`, { method: 'DELETE', token: wsB.token }),
      env.request(`/api/leads/${recordsA.leadId}`, {
        method: 'PUT',
        token: wsB.token,
        body: { name: 'Hacked', company: 'Beta', email: 'hacked@beta.test', source: 'Referral', value: 1, status: 'Lost' },
      }),
      env.request(`/api/leads/${recordsA.leadId}/convert`, { method: 'POST', token: wsB.token }),
      env.request(`/api/leads/${recordsA.leadId}`, { method: 'DELETE', token: wsB.token }),
      env.request(`/api/deals/${recordsA.dealId}/stage`, {
        method: 'PATCH',
        token: wsB.token,
        body: { stage: 'Lost' },
      }),
      env.request(`/api/deals/${recordsA.dealId}`, { method: 'DELETE', token: wsB.token }),
      env.request(`/api/follow-ups/${recordsA.followUpId}/toggle`, {
        method: 'PATCH',
        token: wsB.token,
        body: { completed: true },
      }),
      env.request(`/api/follow-ups/${recordsA.followUpId}`, { method: 'DELETE', token: wsB.token }),
    ];

    const responses = await Promise.all(attempts);
    for (const res of responses) {
      assert.equal(res.status, 404);
    }

    // Verify Workspace A records remain unchanged
    const dashA = await env.request('/api/dashboard', { token: wsA.token });
    assert.equal(dashA.json.kpis.totalCustomers, 1);
    assert.equal(dashA.json.kpis.totalLeads, 1);
    assert.equal(dashA.json.kpis.monthlyRevenue, 99000);
    assert.equal(dashA.json.kpis.pendingFollowUps, 1);
  });
});
