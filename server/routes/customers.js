import express from 'express';
import { query, queryOne, execute } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  cleanText,
  isValidEmail,
  parsePositiveIntId,
  validateEnumValue,
} from '../utils/validation.js';
import { sendCsvResponse } from '../utils/csv.js';
import { enrichFollowUpRow } from '../utils/scheduling.js';
import { computeWeightedValue, getEffectiveProbability } from '../utils/deals.js';

const router = express.Router();
router.use(requireAuth);

const VALID_STATUSES = new Set(['Active', 'Onboarding', 'Inactive']);
const SORT_COLUMN_MAP = {
  id: 'id',
  name: 'LOWER(name)',
  company: 'LOWER(company)',
  email: 'LOWER(email)',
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
      error: `Invalid customer status filter. Allowed values: all, ${Array.from(VALID_STATUSES).join(', ')}.`,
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
  if (opts.search) {
    where += ' AND (LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(company) LIKE ? OR LOWER(location) LIKE ?)';
    const like = `%${opts.search}%`;
    params.push(like, like, like, like);
  }
  return { where, params };
}

// GET /api/customers/export (CSV, registered before /:id)
router.get('/export', async (req, res, next) => {
  try {
    const opts = parseListOptions(req.query);
    if (!opts.ok) return res.status(400).json({ error: opts.error });

    const { where, params } = buildFilterSql(req.user.workspaceId, opts);
    const rows = await query(
      `SELECT id, name, email, phone, company, location, status, notes, created_at
       FROM customers ${where}
       ORDER BY ${opts.sortColumnSql} ${opts.sortDir}, id DESC`,
      params
    );

    return sendCsvResponse(res, {
      filename: 'smartflow-customers.csv',
      headers: [
        { key: 'id', label: 'ID' },
        { key: 'name', label: 'Name' },
        { key: 'email', label: 'Email' },
        { key: 'phone', label: 'Phone' },
        { key: 'company', label: 'Company' },
        { key: 'location', label: 'Location' },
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

// GET /api/customers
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
        `SELECT id, name, email, phone, company, location, status, notes, created_at
         FROM customers ${where}
         ORDER BY ${opts.sortColumnSql} ${opts.sortDir}, id DESC
         LIMIT ${safeLimit} OFFSET ${safeOffset}`,
        params
      ),
      queryOne(`SELECT COUNT(*) AS total FROM customers ${where}`, params),
      query(
        'SELECT status, COUNT(*) AS cnt FROM customers WHERE workspace_id = ? GROUP BY status',
        [req.user.workspaceId]
      ),
    ]);

    const total = Number(countRow?.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / opts.limit));

    const counts = { all: 0, Active: 0, Onboarding: 0, Inactive: 0 };
    for (const g of groupedCounts) {
      const c = Number(g.cnt || 0);
      counts.all += c;
      if (Object.prototype.hasOwnProperty.call(counts, g.status)) {
        counts[g.status] = c;
      }
    }

    return res.json({
      customers: rows,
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

// GET /api/customers/:id/timeline
router.get('/:id/timeline', async (req, res, next) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid customer ID.' });
    }

    const customer = await queryOne(
      'SELECT id, name, email, phone, company, location, status, notes, created_at FROM customers WHERE id = ? AND workspace_id = ?',
      [id, req.user.workspaceId]
    );
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found.' });
    }

    const tz = req.user.workspace?.timezone || 'UTC';
    const [activities, dealRows, followUpRows] = await Promise.all([
      query(
        `SELECT id, type, title, subtitle, related_customer_id, related_lead_id, created_at
         FROM activities
         WHERE workspace_id = ? AND related_customer_id = ?
         ORDER BY created_at DESC, id DESC LIMIT 50`,
        [req.user.workspaceId, id]
      ),
      query(
        `SELECT id, customer_name AS customer, company, value, stage, probability, created_at, updated_at
         FROM deals
         WHERE workspace_id = ? AND (customer_id = ? OR LOWER(company) = LOWER(?))
         ORDER BY updated_at DESC, id DESC LIMIT 20`,
        [req.user.workspaceId, id, customer.company]
      ),
      query(
        `SELECT id, customer_id, lead_id, title, contact_label AS contact, due_label AS datetime, due_at, category, notes, completed, created_at
         FROM follow_ups
         WHERE workspace_id = ? AND (customer_id = ? OR LOWER(contact_label) LIKE ?)
         ORDER BY completed ASC, id DESC LIMIT 20`,
        [req.user.workspaceId, id, `%${String(customer.name || '').toLowerCase()}%`]
      ),
    ]);

    return res.json({
      customer,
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

// POST /api/customers
router.post('/', async (req, res, next) => {
  try {
    const name = cleanText(req.body?.name, 120);
    const email = cleanText(req.body?.email, 160);
    const phone = cleanText(req.body?.phone, 40);
    const company = cleanText(req.body?.company, 140);
    const location = cleanText(req.body?.location, 120);
    const notes = cleanText(req.body?.notes, 1000);

    const statusCheck = validateEnumValue(req.body?.status, VALID_STATUSES, {
      defaultValue: 'Active',
      fieldName: 'Customer status',
    });
    if (!statusCheck.ok) {
      return res.status(400).json({ error: statusCheck.error });
    }

    if (!name || !isValidEmail(email) || !company) {
      return res.status(400).json({ error: 'Name, valid email, and company are required.' });
    }

    const now = new Date().toISOString();
    const result = await execute(
      `INSERT INTO customers (workspace_id, owner_id, name, email, phone, company, location, status, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.user.workspaceId, req.user.id, name, email, phone, company, location, statusCheck.value, notes, now]
    );

    await execute(
      `INSERT INTO activities (workspace_id, user_id, type, title, subtitle, related_customer_id, created_at)
       VALUES (?, ?, 'customer_added', ?, ?, ?, ?)`,
      [req.user.workspaceId, req.user.id, `New customer added — ${company}`, `${name} · Status: ${statusCheck.value}`, result.insertId, now]
    );

    const created = await queryOne(
      'SELECT id, name, email, phone, company, location, status, notes, created_at FROM customers WHERE id = ? AND workspace_id = ?',
      [result.insertId, req.user.workspaceId]
    );
    return res.status(201).json({ customer: created });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/customers/:id
router.put('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid customer ID.' });
    }

    const existing = await queryOne('SELECT id, status FROM customers WHERE id = ? AND workspace_id = ?', [
      id,
      req.user.workspaceId,
    ]);
    if (!existing) {
      return res.status(404).json({ error: 'Customer not found.' });
    }

    const name = cleanText(req.body?.name, 120);
    const email = cleanText(req.body?.email, 160);
    const phone = cleanText(req.body?.phone, 40);
    const company = cleanText(req.body?.company, 140);
    const location = cleanText(req.body?.location, 120);
    const notes = cleanText(req.body?.notes, 1000);

    const statusCheck = validateEnumValue(req.body?.status, VALID_STATUSES, {
      defaultValue: 'Active',
      fieldName: 'Customer status',
    });
    if (!statusCheck.ok) {
      return res.status(400).json({ error: statusCheck.error });
    }

    if (!name || !isValidEmail(email) || !company) {
      return res.status(400).json({ error: 'Name, valid email, and company are required.' });
    }

    await execute(
      `UPDATE customers
       SET name = ?, email = ?, phone = ?, company = ?, location = ?, status = ?, notes = ?
       WHERE id = ? AND workspace_id = ?`,
      [name, email, phone, company, location, statusCheck.value, notes, id, req.user.workspaceId]
    );

    if (existing.status !== statusCheck.value) {
      await execute(
        `INSERT INTO activities (workspace_id, user_id, type, title, subtitle, related_customer_id, created_at)
         VALUES (?, ?, 'customer_updated', ?, ?, ?, ?)`,
        [
          req.user.workspaceId,
          req.user.id,
          `Customer status updated — ${company}`,
          `${name} · ${existing.status} → ${statusCheck.value}`,
          id,
          new Date().toISOString(),
        ]
      );
    }

    const updated = await queryOne(
      'SELECT id, name, email, phone, company, location, status, notes, created_at FROM customers WHERE id = ? AND workspace_id = ?',
      [id, req.user.workspaceId]
    );
    return res.json({ customer: updated });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/customers/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid customer ID.' });
    }

    const result = await execute('DELETE FROM customers WHERE id = ? AND workspace_id = ?', [id, req.user.workspaceId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Customer not found.' });
    }
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
