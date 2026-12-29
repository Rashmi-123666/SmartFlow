import express from 'express';
import { query, queryOne, execute, withTransaction } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  cleanText,
  isValidEmail,
  parseNonNegativeAmount,
  parsePositiveIntId,
  validateEnumValue,
} from '../utils/validation.js';
import { sendCsvResponse } from '../utils/csv.js';
import { enrichFollowUpRow } from '../utils/scheduling.js';
import { computeWeightedValue, getEffectiveProbability } from '../utils/deals.js';

const router = express.Router();
router.use(requireAuth);

const VALID_STATUSES = new Set(['New', 'Contacted', 'Interested', 'Converted', 'Lost']);
const VALID_SOURCES = new Set(['Website Form', 'Referral', 'LinkedIn', 'Cold Outreach']);
const SORT_COLUMN_MAP = {
  id: 'id',
  name: 'LOWER(name)',
  company: 'LOWER(company)',
  source: 'LOWER(source)',
  value: 'estimated_value',
  status: 'status',
  created_at: 'created_at',
};
const VALID_SORT_DIRS = new Set(['asc', 'desc']);
const MAX_PAGE_LIMIT = 100;
const DEFAULT_PAGE_LIMIT = 25;

function parseListOptions(queryParams) {
  const search = cleanText(queryParams.search, 160).toLowerCase();
  const statusParam = cleanText(queryParams.status, 32) || 'all';
  if (statusParam !== 'all' && !VALID_STATUSES.has(statusParam)) {
    return {
      ok: false,
      error: `Invalid lead status filter. Allowed values: all, ${Array.from(VALID_STATUSES).join(', ')}.`,
    };
  }

  const sourceParam = cleanText(queryParams.source, 60) || 'all';
  if (sourceParam !== 'all' && !VALID_SOURCES.has(sourceParam)) {
    return {
      ok: false,
      error: `Invalid lead source filter. Allowed values: all, ${Array.from(VALID_SOURCES).join(', ')}.`,
    };
  }

  const sortByRaw = cleanText(queryParams.sortBy, 32) || 'id';
  if (!Object.prototype.hasOwnProperty.call(SORT_COLUMN_MAP, sortByRaw)) {
    return {
      ok: false,
      error: `Invalid sortBy column. Allowed values: ${Object.keys(SORT_COLUMN_MAP).join(', ')}.`,
    };
  }

  const sortDirRaw = (cleanText(queryParams.sortDir, 10) || 'desc').toLowerCase();
  if (!VALID_SORT_DIRS.has(sortDirRaw)) {
    return { ok: false, error: 'Invalid sortDir value. Allowed values: asc, desc.' };
  }

  let page = 1;
  if (queryParams.page !== undefined && queryParams.page !== '') {
    const parsed = parsePositiveIntId(queryParams.page);
    if (!parsed) return { ok: false, error: 'Page must be a positive integer.' };
    page = parsed;
  }

  let limit = DEFAULT_PAGE_LIMIT;
  if (queryParams.limit !== undefined && queryParams.limit !== '') {
    const parsed = parsePositiveIntId(queryParams.limit);
    if (!parsed) return { ok: false, error: 'Limit must be a positive integer.' };
    limit = Math.min(MAX_PAGE_LIMIT, parsed);
  }

  return {
    ok: true,
    search,
    status: statusParam,
    source: sourceParam,
    sortBy: sortByRaw,
    sortColumnSql: SORT_COLUMN_MAP[sortByRaw],
    sortDir: sortDirRaw.toUpperCase(),
    page,
    limit,
  };
}

function buildFilterSql(workspaceId, opts) {
  let where = 'WHERE workspace_id = ?';
  const params = [workspaceId];

  if (opts.status !== 'all') {
    where += ' AND status = ?';
    params.push(opts.status);
  }
  if (opts.source !== 'all') {
    where += ' AND source = ?';
    params.push(opts.source);
  }
  if (opts.search) {
    where += ' AND (LOWER(name) LIKE ? OR LOWER(company) LIKE ? OR LOWER(source) LIKE ? OR LOWER(email) LIKE ?)';
    const like = `%${opts.search}%`;
    params.push(like, like, like, like);
  }
  return { where, params };
}

// GET /api/leads/export (CSV, registered before /:id)
router.get('/export', async (req, res, next) => {
  try {
    const opts = parseListOptions(req.query);
    if (!opts.ok) return res.status(400).json({ error: opts.error });

    const { where, params } = buildFilterSql(req.user.workspaceId, opts);
    const rows = await query(
      `SELECT id, name, company, email, source, estimated_value AS value, status, notes, converted_customer_id, created_at
       FROM leads ${where}
       ORDER BY ${opts.sortColumnSql} ${opts.sortDir}, id DESC`,
      params
    );

    return sendCsvResponse(res, {
      filename: 'smartflow-leads.csv',
      headers: [
        { key: 'id', label: 'ID' },
        { key: 'name', label: 'Lead Name' },
        { key: 'company', label: 'Company' },
        { key: 'email', label: 'Email' },
        { key: 'source', label: 'Source' },
        { key: 'value', label: 'Estimated Value', value: (r) => Number(r.value || 0) },
        { key: 'status', label: 'Status' },
        { key: 'notes', label: 'Notes' },
        { key: 'created_at', label: 'Created At' },
      ],
      rows,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/leads
router.get('/', async (req, res, next) => {
  try {
    const opts = parseListOptions(req.query);
    if (!opts.ok) return res.status(400).json({ error: opts.error });

    const { where, params } = buildFilterSql(req.user.workspaceId, opts);
    const safeLimit = Math.min(MAX_PAGE_LIMIT, Math.max(1, Math.trunc(opts.limit)));
    const safeOffset = (opts.page - 1) * safeLimit;
    if (!Number.isSafeInteger(safeLimit) || !Number.isSafeInteger(safeOffset) || safeOffset < 0) {
      return res.status(400).json({ error: 'Invalid pagination offset.' });
    }

    const [rows, countRow, groupedCounts] = await Promise.all([
      query(
        `SELECT id, name, company, email, source, estimated_value AS value, status, notes, converted_customer_id, created_at
         FROM leads ${where}
         ORDER BY ${opts.sortColumnSql} ${opts.sortDir}, id DESC
         LIMIT ${safeLimit} OFFSET ${safeOffset}`,
        params
      ),
      queryOne(`SELECT COUNT(*) AS total FROM leads ${where}`, params),
      query('SELECT status, COUNT(*) AS cnt FROM leads WHERE workspace_id = ? GROUP BY status', [req.user.workspaceId]),
    ]);

    const total = Number(countRow?.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / opts.limit));

    const counts = { all: 0, New: 0, Contacted: 0, Interested: 0, Converted: 0, Lost: 0 };
    for (const g of groupedCounts) {
      const c = Number(g.cnt || 0);
      counts.all += c;
      if (Object.prototype.hasOwnProperty.call(counts, g.status)) {
        counts[g.status] = c;
      }
    }

    return res.json({
      leads: rows.map((r) => ({ ...r, value: Number(r.value || 0) })),
      pagination: {
        page: opts.page,
        limit: opts.limit,
        total,
        totalPages,
        hasNext: opts.page < totalPages,
        hasPrev: opts.page > 1,
      },
      sort: { sortBy: opts.sortBy, sortDir: opts.sortDir.toLowerCase() },
      counts,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/leads/:id/timeline
router.get('/:id/timeline', async (req, res, next) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid lead ID.' });
    }

    const lead = await queryOne(
      `SELECT id, name, company, email, source, estimated_value AS value, status, notes, converted_customer_id, created_at
       FROM leads WHERE id = ? AND workspace_id = ?`,
      [id, req.user.workspaceId]
    );
    if (!lead) {
      return res.status(404).json({ error: 'Lead not found.' });
    }

    const tz = req.user.workspace?.timezone || 'UTC';
    const [activities, dealRows, followUpRows] = await Promise.all([
      query(
        `SELECT id, type, title, subtitle, related_customer_id, related_lead_id, created_at
         FROM activities
         WHERE workspace_id = ? AND related_lead_id = ?
         ORDER BY created_at DESC, id DESC LIMIT 50`,
        [req.user.workspaceId, id]
      ),
      query(
        `SELECT id, customer_name AS customer, company, value, stage, probability, created_at, updated_at
         FROM deals
         WHERE workspace_id = ? AND (lead_id = ? OR LOWER(company) = LOWER(?))
         ORDER BY updated_at DESC, id DESC LIMIT 20`,
        [req.user.workspaceId, id, lead.company]
      ),
      query(
        `SELECT id, customer_id, lead_id, title, contact_label AS contact, due_label AS datetime, due_at, category, notes, completed, created_at
         FROM follow_ups
         WHERE workspace_id = ? AND (lead_id = ? OR LOWER(contact_label) LIKE ?)
         ORDER BY completed ASC, id DESC LIMIT 20`,
        [req.user.workspaceId, id, `%${String(lead.name || '').toLowerCase()}%`]
      ),
    ]);

    return res.json({
      lead: { ...lead, value: Number(lead.value || 0) },
      activities,
      deals: dealRows.map((d) => ({
        ...d,
        value: Number(d.value || 0),
        probability: getEffectiveProbability(d.stage, d.probability),
        weightedValue: computeWeightedValue(d.value, d.probability, d.stage),
      })),
      followUps: followUpRows.map((f) => enrichFollowUpRow(f, tz)),
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/leads
router.post('/', async (req, res, next) => {
  try {
    const name = cleanText(req.body?.name, 120);
    const company = cleanText(req.body?.company, 140);
    const email = cleanText(req.body?.email, 160);
    const notes = cleanText(req.body?.notes, 1000);

    const sourceCheck = validateEnumValue(req.body?.source, VALID_SOURCES, {
      defaultValue: 'Website Form',
      fieldName: 'Lead source',
    });
    if (!sourceCheck.ok) return res.status(400).json({ error: sourceCheck.error });

    const statusCheck = validateEnumValue(req.body?.status, VALID_STATUSES, {
      defaultValue: 'New',
      fieldName: 'Lead status',
    });
    if (!statusCheck.ok) return res.status(400).json({ error: statusCheck.error });

    const valueCheck = parseNonNegativeAmount(req.body?.value, { defaultValue: 0, fieldName: 'Lead value' });
    if (!valueCheck.ok) return res.status(400).json({ error: valueCheck.error });

    if (!name || !company || !isValidEmail(email)) {
      return res.status(400).json({ error: 'Lead name, company, and valid email are required.' });
    }

    const now = new Date().toISOString();
    const result = await execute(
      `INSERT INTO leads (workspace_id, owner_id, name, company, email, source, estimated_value, status, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.user.workspaceId, req.user.id, name, company, email, sourceCheck.value, valueCheck.value, statusCheck.value, notes, now]
    );

    await execute(
      `INSERT INTO activities (workspace_id, user_id, type, title, subtitle, related_lead_id, created_at)
       VALUES (?, ?, 'lead_added', ?, ?, ?, ?)`,
      [req.user.workspaceId, req.user.id, `New lead added — ${company}`, `${sourceCheck.value} · Status: ${statusCheck.value}`, result.insertId, now]
    );

    const created = await queryOne(
      `SELECT id, name, company, email, source, estimated_value AS value, status, notes, converted_customer_id, created_at
       FROM leads WHERE id = ? AND workspace_id = ?`,
      [result.insertId, req.user.workspaceId]
    );
    return res.status(201).json({ lead: { ...created, value: Number(created.value || 0) } });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/leads/:id
router.put('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid lead ID.' });
    }

    const existing = await queryOne('SELECT id, status FROM leads WHERE id = ? AND workspace_id = ?', [id, req.user.workspaceId]);
    if (!existing) {
      return res.status(404).json({ error: 'Lead not found.' });
    }

    const name = cleanText(req.body?.name, 120);
    const company = cleanText(req.body?.company, 140);
    const email = cleanText(req.body?.email, 160);
    const notes = cleanText(req.body?.notes, 1000);

    const sourceCheck = validateEnumValue(req.body?.source, VALID_SOURCES, {
      defaultValue: 'Website Form',
      fieldName: 'Lead source',
    });
    if (!sourceCheck.ok) return res.status(400).json({ error: sourceCheck.error });

    const statusCheck = validateEnumValue(req.body?.status, VALID_STATUSES, {
      defaultValue: 'New',
      fieldName: 'Lead status',
    });
    if (!statusCheck.ok) return res.status(400).json({ error: statusCheck.error });

    const valueCheck = parseNonNegativeAmount(req.body?.value, { defaultValue: 0, fieldName: 'Lead value' });
    if (!valueCheck.ok) return res.status(400).json({ error: valueCheck.error });

    if (!name || !company || !isValidEmail(email)) {
      return res.status(400).json({ error: 'Lead name, company, and valid email are required.' });
    }

    await execute(
      `UPDATE leads
       SET name = ?, company = ?, email = ?, source = ?, estimated_value = ?, status = ?, notes = ?
       WHERE id = ? AND workspace_id = ?`,
      [name, company, email, sourceCheck.value, valueCheck.value, statusCheck.value, notes, id, req.user.workspaceId]
    );

    if (existing.status !== statusCheck.value) {
      await execute(
        `INSERT INTO activities (workspace_id, user_id, type, title, subtitle, related_lead_id, created_at)
         VALUES (?, ?, 'lead_updated', ?, ?, ?, ?)`,
        [
          req.user.workspaceId,
          req.user.id,
          `Lead status updated — ${company}`,
          `${name} · ${existing.status} → ${statusCheck.value}`,
          id,
          new Date().toISOString(),
        ]
      );
    }

    const updated = await queryOne(
      `SELECT id, name, company, email, source, estimated_value AS value, status, notes, converted_customer_id, created_at
       FROM leads WHERE id = ? AND workspace_id = ?`,
      [id, req.user.workspaceId]
    );
    return res.json({ lead: { ...updated, value: Number(updated.value || 0) } });
  } catch (err) {
    return next(err);
  }
});

// POST /api/leads/:id/convert (atomic transaction preventing duplicate customer creation)
router.post('/:id/convert', async (req, res, next) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid lead ID.' });
    }

    const result = await withTransaction(async (tx) => {
      const lead = await tx.queryOne('SELECT * FROM leads WHERE id = ? AND workspace_id = ?', [id, req.user.workspaceId]);
      if (!lead) {
        return { errorStatus: 404, error: 'Lead not found.' };
      }
      if (lead.converted_customer_id) {
        return { errorStatus: 409, error: 'Lead has already been converted to a customer.' };
      }

      const now = new Date().toISOString();
      const custRes = await tx.execute(
        `INSERT INTO customers (workspace_id, owner_id, name, email, phone, company, location, status, notes, created_at)
         VALUES (?, ?, ?, ?, '', ?, '', 'Onboarding', ?, ?)`,
        [req.user.workspaceId, req.user.id, lead.name, lead.email, lead.company, lead.notes || '', now]
      );

      const claimRes = await tx.execute(
        `UPDATE leads
         SET status = 'Converted', converted_customer_id = ?
         WHERE id = ? AND workspace_id = ? AND converted_customer_id IS NULL`,
        [custRes.insertId, id, req.user.workspaceId]
      );

      if (claimRes.affectedRows === 0) {
        const conflictErr = new Error('Lead has already been converted to a customer.');
        conflictErr.statusCode = 409;
        throw conflictErr;
      }

      await tx.execute(
        `INSERT INTO activities (workspace_id, user_id, type, title, subtitle, related_customer_id, related_lead_id, created_at)
         VALUES (?, ?, 'deal_won', ?, ?, ?, ?, ?)`,
        [
          req.user.workspaceId,
          req.user.id,
          `Lead converted — ${lead.company}`,
          `${lead.name} moved to Customers (Onboarding)`,
          custRes.insertId,
          id,
          now,
        ]
      );

      const updatedLead = await tx.queryOne(
        `SELECT id, name, company, email, source, estimated_value AS value, status, notes, converted_customer_id, created_at
         FROM leads WHERE id = ? AND workspace_id = ?`,
        [id, req.user.workspaceId]
      );
      const createdCustomer = await tx.queryOne(
        'SELECT id, name, email, phone, company, location, status, notes, created_at FROM customers WHERE id = ? AND workspace_id = ?',
        [custRes.insertId, req.user.workspaceId]
      );

      return { updatedLead, createdCustomer };
    });

    if (result.errorStatus) {
      return res.status(result.errorStatus).json({ error: result.error });
    }

    return res.json({
      lead: { ...result.updatedLead, value: Number(result.updatedLead.value || 0) },
      customer: result.createdCustomer,
    });
  } catch (err) {
    if (err?.statusCode === 409) {
      return res.status(409).json({ error: err.message });
    }
    return next(err);
  }
});

// DELETE /api/leads/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid lead ID.' });
    }

    const result = await execute('DELETE FROM leads WHERE id = ? AND workspace_id = ?', [id, req.user.workspaceId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Lead not found.' });
    }
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
