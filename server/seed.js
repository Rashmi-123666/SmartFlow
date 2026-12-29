import { execute as defaultExecute } from './db.js';

/**
 * Populates a newly registered user's workspace with realistic starter CRM records
 * matching the SmartFlow design screens so tables, Kanban stages, and charts are immediately usable.
 */
export async function seedWorkspaceStarterData(workspaceId, userId, dbClient = null) {
  const execute = dbClient?.execute || defaultExecute;
  const now = new Date();
  const hoursAgo = (h) => new Date(now.getTime() - h * 60 * 60 * 1000).toISOString();

  // 1. Starter Customers
  const starterCustomers = [
    {
      name: 'Maya Lin',
      email: 'maya@harborview.io',
      phone: '(415) 555-0142',
      company: 'Harborview Logistics',
      location: 'San Francisco, CA',
      status: 'Active',
      notes: 'Annual SEO & portal retainer signed in December.',
    },
    {
      name: 'Dr. Elena Rostova',
      email: 'erostova@oakridgedental.com',
      phone: '(512) 555-0198',
      company: 'Oakridge Dental Group',
      location: 'Austin, TX',
      status: 'Active',
      notes: 'Reviewing $12,500 website redesign & local SEO proposal.',
    },
    {
      name: 'Marcus Vance',
      email: 'mvance@beaconretail.co',
      phone: '(312) 555-0174',
      company: 'Beacon Retail',
      location: 'Chicago, IL',
      status: 'Onboarding',
      notes: 'Q1 campaign timeline and asset audit kickoff.',
    },
    {
      name: 'Claire Bennett',
      email: 'claire@cedarlane.studio',
      phone: '(206) 555-0119',
      company: 'Cedar Lane Architecture',
      location: 'Seattle, WA',
      status: 'Active',
      notes: 'Signed retainer invoice; portal onboarding complete.',
    },
    {
      name: 'Devon Brooks',
      email: 'devon@peakfitness.org',
      phone: '(303) 555-0163',
      company: 'Peak Athletics Club',
      location: 'Denver, CO',
      status: 'Inactive',
      notes: 'Paused until summer facility expansion.',
    },
    {
      name: 'Hannah Cho',
      email: 'hannah@vervecoffee.com',
      phone: '(503) 555-0185',
      company: 'Verve Coffee Roasters',
      location: 'Portland, OR',
      status: 'Active',
      notes: 'Ongoing monthly subscription analytics reporting.',
    },
  ];

  const customerIds = {};
  for (const c of starterCustomers) {
    const res = await execute(
      `INSERT INTO customers (workspace_id, owner_id, name, email, phone, company, location, status, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [workspaceId, userId, c.name, c.email, c.phone, c.company, c.location, c.status, c.notes, hoursAgo(120)]
    );
    customerIds[c.company] = res.insertId;
  }

  // 2. Starter Leads
  const starterLeads = [
    {
      name: 'Priya Nair',
      company: 'Summit Solar Co.',
      email: 'priya@summitsolar.co',
      source: 'Website Form',
      estimated_value: 9200,
      status: 'New',
      notes: 'Submitted contact form for commercial solar landing page and CRM sync.',
      converted_customer_id: null,
    },
    {
      name: 'Lucas Meyer',
      company: 'Northwind Freight',
      email: 'lmeyer@northwindfreight.com',
      source: 'LinkedIn',
      estimated_value: 14500,
      status: 'Contacted',
      notes: 'Sent initial intro deck; discovery call booked for Thursday.',
      converted_customer_id: null,
    },
    {
      name: 'Sofia Alvarez',
      company: 'Alvarez Legal LLP',
      email: 'sofia@alvarezlegal.com',
      source: 'Referral',
      estimated_value: 11800,
      status: 'Interested',
      notes: 'Asked for two-phase retainer quote for client intake portal.',
      converted_customer_id: null,
    },
    {
      name: 'Maya Lin',
      company: 'Harborview Logistics',
      email: 'maya@harborview.io',
      source: 'Referral',
      estimated_value: 14800,
      status: 'Converted',
      notes: 'Signed annual SEO and portal retainer.',
      converted_customer_id: customerIds['Harborview Logistics'] || null,
    },
    {
      name: 'Ethan Cole',
      company: 'Redwood Hardware',
      email: 'ethan@redwoodhw.com',
      source: 'Cold Outreach',
      estimated_value: 4200,
      status: 'Lost',
      notes: 'Paused Q1 digital spend until store remodel finishes.',
      converted_customer_id: null,
    },
  ];

  const leadIds = {};
  for (const l of starterLeads) {
    const res = await execute(
      `INSERT INTO leads (workspace_id, owner_id, name, company, email, source, estimated_value, status, notes, converted_customer_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        workspaceId,
        userId,
        l.name,
        l.company,
        l.email,
        l.source,
        l.estimated_value,
        l.status,
        l.notes,
        l.converted_customer_id,
        hoursAgo(48),
      ]
    );
    leadIds[l.company] = res.insertId;
  }

  // 3. Starter Deals
  const starterDeals = [
    { customer_name: 'Priya Nair', company: 'Summit Solar Co.', value: 9200, stage: 'New' },
    { customer_name: 'Owen Grant', company: 'Grant & Co. CPA', value: 6400, stage: 'New' },
    { customer_name: 'Lucas Meyer', company: 'Northwind Freight', value: 14500, stage: 'Contacted' },
    { customer_name: 'Nadia Patel', company: 'Brightleaf Organics', value: 7800, stage: 'Qualified' },
    { customer_name: 'Sofia Alvarez', company: 'Alvarez Legal LLP', value: 11800, stage: 'Qualified' },
    { customer_name: 'Dr. Elena Rostova', company: 'Oakridge Dental Group', value: 12500, stage: 'Proposal Sent' },
    { customer_name: 'Marcus Vance', company: 'Beacon Retail', value: 16200, stage: 'Proposal Sent' },
    { customer_name: 'Maya Lin', company: 'Harborview Logistics', value: 14800, stage: 'Won' },
    { customer_name: 'Claire Bennett', company: 'Cedar Lane Studio', value: 11400, stage: 'Won' },
    { customer_name: 'Ethan Cole', company: 'Redwood Hardware', value: 4200, stage: 'Lost' },
  ];

  for (const d of starterDeals) {
    const cid = customerIds[d.company] || null;
    const lid = leadIds[d.company] || null;
    await execute(
      `INSERT INTO deals (workspace_id, owner_id, customer_id, lead_id, customer_name, company, value, stage, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [workspaceId, userId, cid, lid, d.customer_name, d.company, d.value, d.stage, hoursAgo(72), hoursAgo(24)]
    );
  }

  // 4. Starter Follow-ups
  const starterFollowUps = [
    {
      title: 'Review website proposal',
      contact_label: 'Dr. Elena Rostova · Oakridge Dental Group',
      due_label: 'Dec 23, 2026 · 4:00 PM',
      category: 'overdue',
      notes: 'Follow up on $12,500 website redesign & SEO proposal sent earlier this week.',
      completed: 0,
      company: 'Oakridge Dental Group',
    },
    {
      title: 'Send Q1 campaign timeline',
      contact_label: 'Marcus Vance · Beacon Retail',
      due_label: 'Today · 2:30 PM',
      category: 'today',
      notes: 'Share milestone breakdown and kickoff call invite.',
      completed: 0,
      company: 'Beacon Retail',
    },
    {
      title: 'Discovery call & SEO audit',
      contact_label: 'Priya Nair · Summit Solar Co.',
      due_label: 'Dec 25, 2026 · 11:00 AM',
      category: 'upcoming',
      notes: 'Review current landing page conversion metrics before sending quote.',
      completed: 0,
      company: 'Summit Solar Co.',
    },
    {
      title: 'Onboarding kickoff check-in',
      contact_label: 'Maya Lin · Harborview Logistics',
      due_label: 'Dec 27, 2026 · 10:00 AM',
      category: 'upcoming',
      notes: 'Confirm analytics access and weekly reporting cadence.',
      completed: 0,
      company: 'Harborview Logistics',
    },
    {
      title: 'Share signed retainer invoice',
      contact_label: 'Claire Bennett · Cedar Lane Studio',
      due_label: 'Dec 22, 2026 · 3:15 PM',
      category: 'upcoming',
      notes: 'Sent PDF invoice and welcomed team to SmartFlow portal.',
      completed: 1,
      company: 'Cedar Lane Architecture',
    },
  ];

  for (const f of starterFollowUps) {
    const cid = customerIds[f.company] || null;
    const lid = leadIds[f.company] || null;
    await execute(
      `INSERT INTO follow_ups (workspace_id, owner_id, customer_id, lead_id, title, contact_label, due_label, category, notes, completed, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [workspaceId, userId, cid, lid, f.title, f.contact_label, f.due_label, f.category, f.notes, f.completed, hoursAgo(36)]
    );
  }

  // 5. Starter Activities
  const starterActivities = [
    {
      type: 'deal_won',
      title: 'Deal marked Won — Harborview Logistics',
      subtitle: 'Annual SEO & Portal Retainer · $14,800',
      created_at: hoursAgo(0.3),
      company: 'Harborview Logistics',
    },
    {
      type: 'ai_draft',
      title: 'AI drafted follow-up email for Beacon Retail',
      subtitle: 'Summarized 3 discovery call notes',
      created_at: hoursAgo(1),
      company: 'Beacon Retail',
    },
    {
      type: 'lead_added',
      title: 'New lead added — Summit Solar Co.',
      subtitle: 'Inbound website form · Status: New',
      created_at: hoursAgo(3),
      company: 'Summit Solar Co.',
    },
    {
      type: 'proposal',
      title: 'Proposal sent to Oakridge Dental Group',
      subtitle: 'Website Redesign · $12,500',
      created_at: hoursAgo(26),
      company: 'Oakridge Dental Group',
    },
  ];

  for (const a of starterActivities) {
    await execute(
      `INSERT INTO activities (workspace_id, user_id, type, title, subtitle, related_customer_id, related_lead_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [workspaceId, userId, a.type, a.title, a.subtitle, customerIds[a.company] || null, leadIds[a.company] || null, a.created_at]
    );
  }

  // 6. Monthly Metrics History (Jul - Dec 2026)
  const monthlyRows = [
    { key: '2026-07', label: 'Jul', full: 'July 2026', newLeads: 41, converted: 11, revenue: 31200, target: 35000 },
    { key: '2026-08', label: 'Aug', full: 'August 2026', newLeads: 46, converted: 14, revenue: 36400, target: 38000 },
    { key: '2026-09', label: 'Sep', full: 'September 2026', newLeads: 49, converted: 15, revenue: 39800, target: 40000 },
    { key: '2026-10', label: 'Oct', full: 'October 2026', newLeads: 54, converted: 16, revenue: 44100, target: 42000 },
    { key: '2026-11', label: 'Nov', full: 'November 2026', newLeads: 58, converted: 17, revenue: 42200, target: 45000 },
    { key: '2026-12', label: 'Dec', full: 'December 2026', newLeads: 64, converted: 19, revenue: 48250, target: 45000 },
  ];

  for (const m of monthlyRows) {
    await execute(
      `INSERT INTO monthly_metrics (workspace_id, month_key, month_label, full_label, new_leads, converted_leads, revenue, target_revenue)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [workspaceId, m.key, m.label, m.full, m.newLeads, m.converted, m.revenue, m.target]
    );
  }
}
