import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { startIsolatedTestServer, createTempDbPath, removeDbFiles } from '../helpers/testApp.js';

describe('Phase C integration tests', () => {
  let env;
  let wsA;
  let wsB;

  before(async () => {
    env = await startIsolatedTestServer({ prefix: 'smartflow-phase-c' });
    wsA = await env.registerUser({ fullName: 'Owner A', companyName: 'Workspace A', email: 'phasec-a@example.test' });
    wsB = await env.registerUser({ fullName: 'Owner B', companyName: 'Workspace B', email: 'phasec-b@example.test' });
  });

  after(async () => {
    await env.close();
  });

  it('supports server-side search, filtering, allowlisted sorting, pagination bounds, and workspace isolation for Customers & Leads', async () => {
    const custPayloads = [
      { name: 'Zara Khan', email: 'zara@a.test', company: 'Zephyr Co', status: 'Active' },
      { name: 'Aaron Bell', email: 'aaron@a.test', company: 'Alpha Co', status: 'Onboarding' },
      { name: 'Maya Lin', email: 'maya@a.test', company: 'Harbor Co', status: 'Active' },
      { name: '=HYPERLINK("http://evil")', email: 'formula@a.test', company: 'Safe, "Co"', status: 'Inactive' },
    ];
    for (const c of custPayloads) {
      const r = await env.request('/api/customers', { method: 'POST', token: wsA.token, body: c });
      assert.equal(r.status, 201);
    }
    const custB = await env.request('/api/customers', {
      method: 'POST',
      token: wsB.token,
      body: { name: 'Secret B', email: 'secret@b.test', company: 'B Corp', status: 'Active' },
    });
    assert.equal(custB.status, 201);

    // Pagination limit=2
    const page1 = await env.request('/api/customers?page=1&limit=2&sortBy=name&sortDir=asc', { token: wsA.token });
    assert.equal(page1.status, 200);
    assert.equal(page1.json.customers.length, 2);
    assert.equal(page1.json.pagination.total, 4);
    assert.equal(page1.json.pagination.totalPages, 2);
    assert.equal(page1.json.counts.Active, 2);
    assert.equal(page1.json.customers[0].name, '=HYPERLINK("http://evil")');
    assert.equal(page1.json.customers[1].name, 'Aaron Bell');

    // limit=500 clamped to max 100
    const clamped = await env.request('/api/customers?limit=500', { token: wsA.token });
    assert.equal(clamped.status, 200);
    assert.equal(clamped.json.pagination.limit, 100);

    // Invalid sortBy / sortDir / limit rejected with 400
    assert.equal((await env.request('/api/customers?sortBy=id;DROP', { token: wsA.token })).status, 400);
    assert.equal((await env.request('/api/customers?sortDir=sideways', { token: wsA.token })).status, 400);
    assert.equal((await env.request('/api/customers?limit=0', { token: wsA.token })).status, 400);

    // Status + search filter
    const filtered = await env.request('/api/customers?status=Active&search=Harbor', { token: wsA.token });
    assert.equal(filtered.status, 200);
    assert.equal(filtered.json.customers.length, 1);
    assert.equal(filtered.json.customers[0].name, 'Maya Lin');

    // Workspace B cannot see Workspace A customers
    const bList = await env.request('/api/customers?search=Maya', { token: wsB.token });
    assert.equal(bList.json.customers.length, 0);

    // Leads filtering by source, sorting by value desc, and pagination
    for (const l of [
      { name: 'Lead One', company: 'C1', email: 'l1@a.test', source: 'LinkedIn', value: 1200, status: 'New' },
      { name: 'Lead Two', company: 'C2', email: 'l2@a.test', source: 'Referral', value: 9800, status: 'Interested' },
      { name: 'Lead Three', company: 'C3', email: 'l3@a.test', source: 'LinkedIn', value: 4500, status: 'Converted' },
    ]) {
      assert.equal((await env.request('/api/leads', { method: 'POST', token: wsA.token, body: l })).status, 201);
    }
    const leadFilter = await env.request('/api/leads?source=LinkedIn&sortBy=value&sortDir=desc&limit=2', {
      token: wsA.token,
    });
    assert.equal(leadFilter.status, 200);
    assert.equal(leadFilter.json.leads.length, 2);
    assert.equal(leadFilter.json.leads[0].value, 4500);
    assert.equal(leadFilter.json.leads[1].value, 1200);
    assert.equal((await env.request('/api/leads?sortBy=notes', { token: wsA.token })).status, 400);
  });

  it('returns workspace-scoped customer and lead activity timelines and rejects cross-workspace access', async () => {
    const custRes = await env.request('/api/customers', {
      method: 'POST',
      token: wsA.token,
      body: { name: 'Timeline Cust', company: 'Timeline Co', email: 'tc@a.test', status: 'Active' },
    });
    const custId = custRes.json.customer.id;
    await env.request(`/api/customers/${custId}`, {
      method: 'PUT',
      token: wsA.token,
      body: { name: 'Timeline Cust', company: 'Timeline Co', email: 'tc@a.test', status: 'Onboarding' },
    });

    const leadRes = await env.request('/api/leads', {
      method: 'POST',
      token: wsA.token,
      body: { name: 'Timeline Lead', company: 'Lead Co', email: 'tl@a.test', source: 'Referral', value: 5000, status: 'New' },
    });
    const leadId = leadRes.json.lead.id;
    await env.request(`/api/leads/${leadId}`, {
      method: 'PUT',
      token: wsA.token,
      body: { name: 'Timeline Lead', company: 'Lead Co', email: 'tl@a.test', source: 'Referral', value: 5000, status: 'Interested' },
    });

    const custTimeline = await env.request(`/api/customers/${custId}/timeline`, { token: wsA.token });
    assert.equal(custTimeline.status, 200);
    assert.ok(custTimeline.json.activities.length >= 2);

    const leadTimeline = await env.request(`/api/leads/${leadId}/timeline`, { token: wsA.token });
    assert.equal(leadTimeline.status, 200);
    assert.ok(leadTimeline.json.activities.length >= 2);

    // Cross-workspace timeline requests return 404
    assert.equal((await env.request(`/api/customers/${custId}/timeline`, { token: wsB.token })).status, 404);
    assert.equal((await env.request(`/api/leads/${leadId}/timeline`, { token: wsB.token })).status, 404);
  });

  it('handles deal probabilities, full deal edits, weighted forecasts, and dashboard/report parity across 30d/6m/ytd', async () => {
    const d1 = await env.request('/api/deals', {
      method: 'POST',
      token: wsA.token,
      body: { customer: 'D1', company: 'Alpha', value: 10000, stage: 'Proposal Sent', probability: 60 },
    });
    assert.equal(d1.status, 201);
    assert.equal(d1.json.deal.probability, 60);
    assert.equal(d1.json.deal.weightedValue, 6000);

    // Edit deal via PUT
    const d1Edited = await env.request(`/api/deals/${d1.json.deal.id}`, {
      method: 'PUT',
      token: wsA.token,
      body: { customer: 'D1 Edited', company: 'Alpha Plus', value: 12000, stage: 'Proposal Sent', probability: 80 },
    });
    assert.equal(d1Edited.status, 200);
    assert.equal(d1Edited.json.deal.weightedValue, 9600);

    // Cross-workspace PUT blocked with 404
    assert.equal(
      (
        await env.request(`/api/deals/${d1.json.deal.id}`, {
          method: 'PUT',
          token: wsB.token,
          body: { customer: 'Hack', company: 'X', value: 1, stage: 'New', probability: 10 },
        })
      ).status,
      404
    );

    // Add Won deal (100%) and Lost deal (0%)
    const dWon = await env.request('/api/deals', {
      method: 'POST',
      token: wsA.token,
      body: { customer: 'Winner', company: 'WinCo', value: 5000, stage: 'New' },
    });
    const patchedWon = await env.request(`/api/deals/${dWon.json.deal.id}/stage`, {
      method: 'PATCH',
      token: wsA.token,
      body: { stage: 'Won' },
    });
    assert.equal(patchedWon.json.deal.probability, 100);

    const dLost = await env.request('/api/deals', {
      method: 'POST',
      token: wsA.token,
      body: { customer: 'Loser', company: 'LoseCo', value: 3000, stage: 'Lost', probability: 50 },
    });
    assert.equal(dLost.json.deal.probability, 0);

    const dealsList = await env.request('/api/deals', { token: wsA.token });
    assert.equal(dealsList.json.forecast.openPipelineValue, 12000);
    assert.equal(dealsList.json.forecast.weightedForecast, 9600);
    assert.equal(dealsList.json.forecast.wonValue, 5000);
    assert.equal(dealsList.json.forecast.lostValue, 3000);
    assert.equal(dealsList.json.forecast.totalExpectedRevenue, 14600);

    // Dashboard & Reports parity across 30d, 6m, and ytd
    for (const range of ['30d', '6m', 'ytd']) {
      const dash = await env.request(`/api/dashboard?range=${range}`, { token: wsA.token });
      const rep = await env.request(`/api/reports?range=${range}`, { token: wsA.token });
      assert.equal(dash.status, 200);
      assert.equal(rep.status, 200);
      assert.equal(dash.json.range, range);
      assert.equal(rep.json.range, range);
      assert.equal(dash.json.kpis.periodRevenue, rep.json.summary.totalRevenue);
      assert.equal(dash.json.kpis.weightedPipelineValue, dealsList.json.forecast.weightedForecast);
      assert.equal(rep.json.dealSummary.weightedPipelineValue, dealsList.json.forecast.weightedForecast);
      assert.equal(rep.json.dealSummary.totalExpectedRevenue, dealsList.json.forecast.totalExpectedRevenue);
    }
  });

  it('supports timezone-aware follow-up scheduling, editing, legacy due_at=null rows, and workspace-validated links', async () => {
    // Set Workspace A timezone to Asia/Kolkata
    const tzRes = await env.request('/api/settings/business', {
      method: 'PUT',
      token: wsA.token,
      body: { name: 'Workspace A', currency: 'USD', timezone: 'Asia/Kolkata' },
    });
    assert.equal(tzRes.status, 200);

    const pastIso = new Date(Date.now() - 2 * 3600_000).toISOString();
    const futureIso = new Date(Date.now() + 3 * 86400_000).toISOString();

    const overdue = await env.request('/api/follow-ups', {
      method: 'POST',
      token: wsA.token,
      body: { title: 'Overdue Task', contact: 'Alice', dueAt: pastIso, notes: 'Missed call' },
    });
    assert.equal(overdue.status, 201);
    assert.equal(overdue.json.followUp.category, 'overdue');
    assert.equal(overdue.json.followUp.isOverdue, true);

    // Edit follow-up to future date -> becomes upcoming
    const updated = await env.request(`/api/follow-ups/${overdue.json.followUp.id}`, {
      method: 'PUT',
      token: wsA.token,
      body: { title: 'Rescheduled Task', contact: 'Alice', dueAt: futureIso, notes: 'Moved' },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.followUp.category, 'upcoming');
    assert.equal(updated.json.followUp.isOverdue, false);

    // Legacy follow-up row without dueAt preserves fallback category safely
    const legacy = await env.request('/api/follow-ups', {
      method: 'POST',
      token: wsA.token,
      body: { title: 'Legacy Task', contact: 'Bob', datetime: 'Someday', category: 'today' },
    });
    assert.equal(legacy.status, 201);
    assert.equal(legacy.json.followUp.due_at, null);
    assert.equal(legacy.json.followUp.category, 'today');

    // Cross-workspace edit blocked with 404
    assert.equal(
      (
        await env.request(`/api/follow-ups/${overdue.json.followUp.id}`, {
          method: 'PUT',
          token: wsB.token,
          body: { title: 'Tamper', contact: 'X', dueAt: futureIso },
        })
      ).status,
      404
    );

    // Linking a customerId belonging to Workspace B rejected with 400
    const bCusts = await env.request('/api/customers', { token: wsB.token });
    const badLink = await env.request('/api/follow-ups', {
      method: 'POST',
      token: wsA.token,
      body: { title: 'Bad Link', contact: 'X', dueAt: futureIso, customerId: bCusts.json.customers[0].id },
    });
    assert.equal(badLink.status, 400);
  });

  it('exports safe, RFC 4180 escaped, formula-neutralized, workspace-isolated CSVs for Customers, Leads, and Reports', async () => {
    const custCsv = await env.request('/api/customers/export?sortBy=name&sortDir=asc', { token: wsA.token });
    assert.equal(custCsv.status, 200);
    assert.match(custCsv.headers.get('content-type') || '', /text\/csv/i);
    assert.equal(custCsv.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(custCsv.text.includes('"\'=HYPERLINK(""http://evil"")"'));
    assert.ok(custCsv.text.includes('"Safe, ""Co"""'));
    assert.equal(custCsv.text.includes('Secret B'), false);

    const leadCsv = await env.request('/api/leads/export', { token: wsA.token });
    assert.equal(leadCsv.status, 200);
    assert.match(leadCsv.headers.get('content-type') || '', /text\/csv/i);
    assert.ok(leadCsv.text.includes('Lead Two'));

    const reportCsv = await env.request('/api/reports/export?range=6m', { token: wsA.token });
    assert.equal(reportCsv.status, 200);
    assert.match(reportCsv.headers.get('content-type') || '', /text\/csv/i);
    assert.ok(reportCsv.text.includes('Closed-Won Revenue'));
    assert.ok(reportCsv.text.includes('TOTAL ('));
    assert.ok(reportCsv.text.includes('5000'));
  });

  it('additively migrates legacy deals (backfilling probability by stage) and follow_ups (nullable due_at)', async () => {
    const legacyDbPath = createTempDbPath('smartflow-phasec-mig');
    try {
      const raw = new DatabaseSync(legacyDbPath);
      raw.exec(`
        CREATE TABLE workspaces (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          currency TEXT NOT NULL DEFAULT 'USD',
          timezone TEXT NOT NULL DEFAULT 'UTC',
          default_landing_view TEXT NOT NULL DEFAULT 'dashboard',
          created_at TEXT NOT NULL
        );
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          workspace_id INTEGER NOT NULL,
          full_name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'Owner',
          created_at TEXT NOT NULL
        );
        CREATE TABLE deals (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          workspace_id INTEGER NOT NULL,
          customer_id INTEGER,
          customer_name TEXT NOT NULL,
          company TEXT NOT NULL,
          value REAL NOT NULL DEFAULT 0,
          stage TEXT NOT NULL DEFAULT 'New',
          created_at TEXT NOT NULL
        );
        CREATE TABLE follow_ups (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          workspace_id INTEGER NOT NULL,
          customer_id INTEGER,
          lead_id INTEGER,
          title TEXT NOT NULL,
          contact_label TEXT NOT NULL,
          due_label TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'upcoming',
          notes TEXT NOT NULL DEFAULT '',
          completed INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );
        INSERT INTO workspaces (id, name, created_at) VALUES (1, 'Legacy Co', '2026-01-01T00:00:00.000Z');
        INSERT INTO deals (workspace_id, customer_name, company, value, stage, created_at) VALUES
          (1, 'A', 'CoA', 1000, 'Proposal Sent', '2026-01-01T00:00:00.000Z'),
          (1, 'B', 'CoB', 2000, 'Won', '2026-01-01T00:00:00.000Z'),
          (1, 'C', 'CoC', 3000, 'Lost', '2026-01-01T00:00:00.000Z');
        INSERT INTO follow_ups (workspace_id, title, contact_label, due_label, category, created_at) VALUES
          (1, 'Old reminder', 'Alice', 'Jan 2', 'upcoming', '2026-01-01T00:00:00.000Z');
      `);
      raw.close();

      const script = `
        import { initDatabase, closeDatabase, query } from './server/db.js';
        await initDatabase();
        await initDatabase(); // Verify idempotency
        const deals = await query('SELECT customer_name, stage, probability FROM deals ORDER BY id ASC');
        const followUps = await query('SELECT title, due_at, category FROM follow_ups ORDER BY id ASC');
        console.log(JSON.stringify({ deals, followUps }));
        await closeDatabase();
      `;
      const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        env: {
          ...process.env,
          NODE_ENV: 'test',
          USE_SQLITE: 'true',
          SQLITE_DB_PATH: legacyDbPath,
          JWT_SECRET: '0123456789abcdef0123456789abcdef',
        },
        encoding: 'utf8',
      });
      const parsed = JSON.parse(out.trim().split('\n').pop());
      assert.deepEqual(parsed.deals, [
        { customer_name: 'A', stage: 'Proposal Sent', probability: 75 },
        { customer_name: 'B', stage: 'Won', probability: 100 },
        { customer_name: 'C', stage: 'Lost', probability: 0 },
      ]);
      assert.deepEqual(parsed.followUps, [
        { title: 'Old reminder', due_at: null, category: 'upcoming' },
      ]);
    } finally {
      removeDbFiles(legacyDbPath);
    }
  });
});
