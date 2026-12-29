import { query } from '../db.js';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'about', 'that', 'this', 'from', 'have', 'has', 'are', 'was',
  'were', 'what', 'which', 'who', 'whom', 'when', 'where', 'why', 'how', 'can', 'could', 'would',
  'should', 'will', 'please', 'give', 'show', 'list', 'tell', 'me', 'my', 'our', 'all', 'any',
  'some', 'need', 'want', 'draft', 'write', 'send', 'summarize', 'summary', 'analyze', 'analysis',
  'status', 'report', 'quick', 'overview', 'crm', 'smartflow', 'data', 'records', 'using', 'into',
  'current', 'latest', 'recent', 'next', 'steps', 'email', 'note', 'notes', 'more', 'most', 'top',
]);

const MAX_ROWS_PER_DOMAIN = 10;

export function detectRelevantIntents(message) {
  const lower = String(message || '').toLowerCase();
  const intents = new Set();

  if (/\b(customer|customers|client|clients|account|accounts|onboarding|inactive|phone|contact|directory)\b/.test(lower)) {
    intents.add('customers');
  }
  if (/\b(lead|leads|prospect|prospects|convert|converted|conversion|referral|referrals|linkedin|website form|cold outreach|qualification|discovery|source|sources|channel)\b/.test(lower)) {
    intents.add('leads');
  }
  if (/\b(deal|deals|pipeline|stage|stages|proposal|negotiation|won|lost|win rate|forecast|opportunity|opportunities)\b/.test(lower)) {
    intents.add('deals');
  }
  if (/\b(follow[- ]?up|follow[- ]?ups|task|tasks|reminder|reminders|overdue|today|due|call|schedule|pending|upcoming|meeting)\b/.test(lower)) {
    intents.add('followUps');
  }
  if (/\b(revenue|sales|performance|earnings|income|month|monthly|quarter|ytd|total|growth|kpi|kpis|metric|metrics|overview|business|report|reports|summary|summarize)\b/.test(lower)) {
    intents.add('revenue');
  }
  if (/\b(activit|recent|latest|history|timeline|log|logs|updated|happened)\b/.test(lower)) {
    intents.add('activities');
  }

  const wantsContactDetails = /\b(email|e-mail|phone|call|draft|reach|contact info|address)\b/.test(lower);
  const searchTerms = extractSearchTerms(lower);

  // If the question doesn't match a specific domain keyword, include compact KPIs plus name-based lookup.
  if (intents.size === 0) {
    intents.add('revenue');
    if (searchTerms.length > 0) {
      intents.add('customers');
      intents.add('leads');
      intents.add('deals');
      intents.add('followUps');
    }
  }

  // Drafting an email or summarizing a named company benefits from matching customer/lead/deal/follow-up context.
  if (wantsContactDetails && searchTerms.length > 0) {
    intents.add('customers');
    intents.add('leads');
    intents.add('followUps');
  }

  return {
    intents: Array.from(intents),
    has: (name) => intents.has(name),
    wantsContactDetails,
    searchTerms,
  };
}

function extractSearchTerms(lowerMessage) {
  const words = lowerMessage
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return Array.from(new Set(words)).slice(0, 4);
}

function formatMoney(amount, currency) {
  const num = Number(amount) || 0;
  return `${currency} ${num.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

function matchesSearch(row, fields, searchTerms) {
  if (searchTerms.length === 0) return false;
  const hay = fields.map((f) => String(row[f] || '').toLowerCase()).join(' ');
  return searchTerms.some((term) => hay.includes(term));
}

function prioritizeAndLimit(rows, fields, searchTerms, limit = MAX_ROWS_PER_DOMAIN) {
  if (searchTerms.length === 0) {
    return rows.slice(0, limit);
  }
  const matched = rows.filter((r) => matchesSearch(r, fields, searchTerms));
  if (matched.length > 0) {
    return matched.slice(0, limit);
  }
  return rows.slice(0, limit);
}

function currentMonthPrefix(timeZone) {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
    });
    const parts = {};
    for (const p of fmt.formatToParts(new Date())) {
      if (p.type !== 'literal') parts[p.type] = p.value;
    }
    return `${parts.year}-${parts.month}`;
  } catch {
    const now = new Date();
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  }
}

function timestampToMonthKey(raw, timeZone) {
  if (!raw) return '';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return '';
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
    });
    const parts = {};
    for (const p of fmt.formatToParts(date)) {
      if (p.type !== 'literal') parts[p.type] = p.value;
    }
    return `${parts.year}-${parts.month}`;
  } catch {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  }
}

/**
 * Retrieves only the minimum relevant, read-only workspace CRM records for a user prompt.
 * Every SQL query is strictly parameterized and scoped to the authenticated workspaceId.
 */
export async function buildWorkspaceContext({ workspaceId, user, message }) {
  const { intents, has, wantsContactDetails, searchTerms } = detectRelevantIntents(message);
  const currency = user?.workspace?.currency || 'USD';
  const timeZone = user?.workspace?.timezone || 'UTC';
  const lines = [
    `User: ${user.fullName} (${user.roleTitle || 'Team Member'})`,
    `Workspace: ${user.workspace.name} | Industry: ${user.workspace.industry || 'General'} | Currency: ${currency} | Timezone: ${timeZone}`,
    `Data retrieved for domains: ${intents.join(', ')}`,
  ];

  const needCustomers = has('customers');
  const needLeads = has('leads') || has('revenue');
  const needDeals = has('deals') || has('revenue');
  const needFollowUps = has('followUps');
  const needActivities = has('activities');
  const needCustomerCount = has('revenue');

  const [customers, leads, deals, followUps, activities] = await Promise.all([
    needCustomers || needCustomerCount
      ? query(
          needCustomers
            ? 'SELECT name, company, status, location, email, phone, notes FROM customers WHERE workspace_id = ? ORDER BY id DESC LIMIT 100'
            : 'SELECT id, status FROM customers WHERE workspace_id = ?',
          [workspaceId]
        )
      : Promise.resolve(null),
    needLeads
      ? query(
          'SELECT name, company, email, source, estimated_value, status, notes, created_at FROM leads WHERE workspace_id = ? ORDER BY id DESC LIMIT 100',
          [workspaceId]
        )
      : Promise.resolve(null),
    needDeals
      ? query(
          'SELECT customer_name, company, value, stage, created_at, updated_at FROM deals WHERE workspace_id = ? ORDER BY id DESC LIMIT 100',
          [workspaceId]
        )
      : Promise.resolve(null),
    needFollowUps
      ? query(
          'SELECT title, contact_label, due_label, category, notes, completed FROM follow_ups WHERE workspace_id = ? ORDER BY completed ASC, id DESC LIMIT 100',
          [workspaceId]
        )
      : Promise.resolve(null),
    needActivities
      ? query(
          'SELECT type, title, subtitle, created_at FROM activities WHERE workspace_id = ? ORDER BY created_at DESC, id DESC LIMIT 8',
          [workspaceId]
        )
      : Promise.resolve(null),
  ]);

  if (has('revenue')) {
    const thisMonth = currentMonthPrefix(timeZone);
    const totalCustomers = customers ? customers.length : 0;
    const totalLeads = leads ? leads.length : 0;
    const convertedLeads = leads ? leads.filter((l) => l.status === 'Converted').length : 0;
    const convRate = totalLeads > 0 ? ((convertedLeads / totalLeads) * 100).toFixed(1) : '0.0';
    const wonDeals = deals ? deals.filter((d) => d.stage === 'Won') : [];
    const activeDeals = deals ? deals.filter((d) => d.stage !== 'Won' && d.stage !== 'Lost') : [];
    const lostDeals = deals ? deals.filter((d) => d.stage === 'Lost') : [];
    const totalWonRev = wonDeals.reduce((s, d) => s + (Number(d.value) || 0), 0);
    const curMonthWonRev = wonDeals
      .filter((d) => timestampToMonthKey(d.updated_at || d.created_at, timeZone) === thisMonth)
      .reduce((s, d) => s + (Number(d.value) || 0), 0);
    const activePipelineVal = activeDeals.reduce((s, d) => s + (Number(d.value) || 0), 0);
    const closedCount = wonDeals.length + lostDeals.length;
    const winRate = closedCount > 0 ? ((wonDeals.length / closedCount) * 100).toFixed(1) : '0.0';

    lines.push(
      `Business Summary (live from database):`,
      `- Customers: ${totalCustomers}`,
      `- Leads: ${totalLeads} total, ${convertedLeads} converted (${convRate}% conversion rate)`,
      `- Pipeline: ${activeDeals.length} active deals (${formatMoney(activePipelineVal, currency)}), ${wonDeals.length} won (${formatMoney(totalWonRev, currency)} total), ${lostDeals.length} lost (${winRate}% win rate)`,
      `- Closed-won revenue in ${thisMonth}: ${formatMoney(curMonthWonRev, currency)}`
    );
  }

  if (has('customers') && customers) {
    const selected = prioritizeAndLimit(customers, ['name', 'company', 'status', 'location', 'notes'], searchTerms);
    if (selected.length === 0) {
      lines.push('Customers: No customer records found in this workspace.');
    } else {
      lines.push(`Customers (showing ${selected.length} of ${customers.length}):`);
      for (const c of selected) {
        const contactBit = wantsContactDetails
          ? ` | Email: ${c.email || 'n/a'} | Phone: ${c.phone || 'n/a'}`
          : '';
        const noteBit = c.notes ? ` | Note: ${String(c.notes).slice(0, 140)}` : '';
        lines.push(`- ${c.name} (${c.company}) [${c.status}${c.location ? `, ${c.location}` : ''}]${contactBit}${noteBit}`);
      }
    }
  }

  if (has('leads') && leads) {
    const statusCounts = { New: 0, Contacted: 0, Interested: 0, Converted: 0, Lost: 0 };
    for (const l of leads) {
      if (statusCounts[l.status] !== undefined) statusCounts[l.status] += 1;
    }
    const convRate = leads.length > 0 ? ((statusCounts.Converted / leads.length) * 100).toFixed(1) : '0.0';
    const selected = prioritizeAndLimit(leads, ['name', 'company', 'source', 'status', 'notes'], searchTerms);

    lines.push(
      `Leads Summary: ${leads.length} total (New: ${statusCounts.New}, Contacted: ${statusCounts.Contacted}, Interested: ${statusCounts.Interested}, Converted: ${statusCounts.Converted}, Lost: ${statusCounts.Lost}; Conversion rate: ${convRate}%)`
    );
    if (selected.length > 0) {
      lines.push(`Leads (showing ${selected.length} of ${leads.length}):`);
      for (const l of selected) {
        const emailBit = wantsContactDetails && l.email ? ` | Email: ${l.email}` : '';
        const noteBit = l.notes ? ` | Note: ${String(l.notes).slice(0, 140)}` : '';
        lines.push(
          `- ${l.name} (${l.company}) | Source: ${l.source} | Est: ${formatMoney(l.estimated_value, currency)} | Status: ${l.status}${emailBit}${noteBit}`
        );
      }
    }
  }

  if (has('deals') && deals) {
    const stageCounts = {};
    for (const d of deals) {
      stageCounts[d.stage] = (stageCounts[d.stage] || 0) + 1;
    }
    const stageSummary = Object.entries(stageCounts)
      .map(([k, v]) => `${k}: ${v}`)
      .join(', ');
    const selected = prioritizeAndLimit(deals, ['customer_name', 'company', 'stage'], searchTerms);
    if (deals.length === 0) {
      lines.push('Deals: No deal records found in this workspace.');
    } else {
      lines.push(`Deals Summary: ${deals.length} total (${stageSummary})`);
      lines.push(`Deals (showing ${selected.length} of ${deals.length}):`);
      for (const d of selected) {
        lines.push(`- ${d.customer_name} / ${d.company}: ${formatMoney(d.value, currency)} | Stage: ${d.stage}`);
      }
    }
  }

  if (has('followUps') && followUps) {
    const pending = followUps.filter((f) => !f.completed);
    const overdue = pending.filter((f) => f.category === 'overdue');
    const today = pending.filter((f) => f.category === 'today');
    const upcoming = pending.filter((f) => f.category === 'upcoming');
    const completed = followUps.filter((f) => f.completed);
    const selected = prioritizeAndLimit(followUps, ['title', 'contact_label', 'category', 'notes'], searchTerms);

    lines.push(
      `Follow-ups Summary: ${pending.length} pending (Overdue: ${overdue.length}, Today: ${today.length}, Upcoming: ${upcoming.length}), ${completed.length} completed`
    );
    if (selected.length > 0) {
      lines.push(`Follow-ups (showing ${selected.length} of ${followUps.length}):`);
      for (const f of selected) {
        const state = f.completed ? 'completed' : f.category;
        const noteBit = f.notes ? ` | Note: ${String(f.notes).slice(0, 140)}` : '';
        lines.push(`- ${f.title} (${f.contact_label}) | Due: ${f.due_label} | Status: ${state}${noteBit}`);
      }
    }
  }

  if (has('activities') && activities) {
    if (activities.length === 0) {
      lines.push('Recent Activities: No activity records found in this workspace.');
    } else {
      lines.push(`Recent Activities (latest ${activities.length}):`);
      for (const a of activities) {
        lines.push(`- [${a.type}] ${a.title}${a.subtitle ? ` — ${a.subtitle}` : ''} (${a.created_at})`);
      }
    }
  }

  return {
    intents,
    summaryText: lines.join('\n'),
  };
}
