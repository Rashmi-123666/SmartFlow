import express from 'express';
import { query, queryOne, execute } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  cleanText,
  formatMoneyWithCurrency,
  parseNonNegativeAmount,
  parsePositiveIntId,
  validateEnumValue,
} from '../utils/validation.js';
import {
  VALID_DEAL_STAGES,
  computePipelineForecast,
  computeWeightedValue,
  getDefaultProbabilityForStage,
  getEffectiveProbability,
  parseDealProbability,
} from '../utils/deals.js';

const router = express.Router();
router.use(requireAuth);

function formatDealRow(r) {
  const value = Number(r.value || 0);
  const probability = getEffectiveProbability(r.stage, r.probability);
  return {
    ...r,
    value,
    probability,
    weightedValue: computeWeightedValue(value, probability, r.stage),
  };
}

// GET /api/deals
router.get('/', async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT id, customer_id, lead_id, customer_name AS customer, company, value, stage, probability, created_at, updated_at
       FROM deals
       WHERE workspace_id = ?
       ORDER BY id DESC`,
      [req.user.workspaceId]
    );
    const deals = rows.map(formatDealRow);
    const forecast = computePipelineForecast(deals);
    return res.json({ deals, forecast });
  } catch (err) {
    return next(err);
  }
});

// POST /api/deals
router.post('/', async (req, res, next) => {
  try {
    const customer = cleanText(req.body?.customer, 120);
    const company = cleanText(req.body?.company, 140);

    const valueCheck = parseNonNegativeAmount(req.body?.value, { defaultValue: 0, fieldName: 'Deal value' });
    if (!valueCheck.ok) return res.status(400).json({ error: valueCheck.error });

    const stageCheck = validateEnumValue(req.body?.stage, VALID_DEAL_STAGES, {
      defaultValue: 'New',
      fieldName: 'Pipeline stage',
    });
    if (!stageCheck.ok) return res.status(400).json({ error: stageCheck.error });

    const probCheck = parseDealProbability(req.body?.probability, stageCheck.value);
    if (!probCheck.ok) return res.status(400).json({ error: probCheck.error });

    if (!customer || !company) {
      return res.status(400).json({ error: 'Customer name and company are required.' });
    }

    const currency = req.user.workspace?.currency || 'USD';
    const now = new Date().toISOString();
    const matchedCustomer = await queryOne(
      'SELECT id FROM customers WHERE workspace_id = ? AND LOWER(company) = LOWER(?) LIMIT 1',
      [req.user.workspaceId, company]
    );
    const matchedLead = await queryOne(
      'SELECT id FROM leads WHERE workspace_id = ? AND LOWER(company) = LOWER(?) LIMIT 1',
      [req.user.workspaceId, company]
    );

    const result = await execute(
      `INSERT INTO deals (workspace_id, owner_id, customer_id, lead_id, customer_name, company, value, stage, probability, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.workspaceId,
        req.user.id,
        matchedCustomer ? matchedCustomer.id : null,
        matchedLead ? matchedLead.id : null,
        customer,
        company,
        valueCheck.value,
        stageCheck.value,
        probCheck.value,
        now,
        now,
      ]
    );

    await execute(
      `INSERT INTO activities (workspace_id, user_id, type, title, subtitle, related_customer_id, related_lead_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.workspaceId,
        req.user.id,
        stageCheck.value === 'Won' ? 'deal_won' : 'proposal',
        stageCheck.value === 'Won' ? `Deal marked Won — ${company}` : `New deal added — ${company}`,
        `${customer} · ${formatMoneyWithCurrency(valueCheck.value, currency)} · ${stageCheck.value}`,
        matchedCustomer ? matchedCustomer.id : null,
        matchedLead ? matchedLead.id : null,
        now,
      ]
    );

    const created = await queryOne(
      `SELECT id, customer_id, lead_id, customer_name AS customer, company, value, stage, probability, created_at, updated_at
       FROM deals WHERE id = ? AND workspace_id = ?`,
      [result.insertId, req.user.workspaceId]
    );
    return res.status(201).json({ deal: formatDealRow(created) });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/deals/:id (edit deal details, value, stage, and probability)
router.put('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid deal ID.' });
    }

    const existing = await queryOne('SELECT * FROM deals WHERE id = ? AND workspace_id = ?', [id, req.user.workspaceId]);
    if (!existing) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    const customer = cleanText(req.body?.customer, 120);
    const company = cleanText(req.body?.company, 140);
    if (!customer || !company) {
      return res.status(400).json({ error: 'Customer name and company are required.' });
    }

    const valueCheck = parseNonNegativeAmount(req.body?.value, { defaultValue: 0, fieldName: 'Deal value' });
    if (!valueCheck.ok) return res.status(400).json({ error: valueCheck.error });

    const stageCheck = validateEnumValue(req.body?.stage, VALID_DEAL_STAGES, {
      defaultValue: existing.stage,
      fieldName: 'Pipeline stage',
    });
    if (!stageCheck.ok) return res.status(400).json({ error: stageCheck.error });

    const probInput =
      req.body?.probability !== undefined && req.body?.probability !== ''
        ? req.body.probability
        : stageCheck.value !== existing.stage
          ? getDefaultProbabilityForStage(stageCheck.value)
          : existing.probability;
    const probCheck = parseDealProbability(probInput, stageCheck.value);
    if (!probCheck.ok) return res.status(400).json({ error: probCheck.error });

    const currency = req.user.workspace?.currency || 'USD';
    const now = new Date().toISOString();

    await execute(
      `UPDATE deals
       SET customer_name = ?, company = ?, value = ?, stage = ?, probability = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`,
      [customer, company, valueCheck.value, stageCheck.value, probCheck.value, now, id, req.user.workspaceId]
    );

    if (
      existing.stage !== stageCheck.value ||
      Number(existing.value) !== valueCheck.value ||
      Number(existing.probability) !== probCheck.value
    ) {
      await execute(
        `INSERT INTO activities (workspace_id, user_id, type, title, subtitle, related_customer_id, related_lead_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          req.user.workspaceId,
          req.user.id,
          stageCheck.value === 'Won' ? 'deal_won' : 'proposal',
          `Deal updated — ${company}`,
          `${customer} · ${formatMoneyWithCurrency(valueCheck.value, currency)} · ${stageCheck.value} (${probCheck.value}%)`,
          existing.customer_id || null,
          existing.lead_id || null,
          now,
        ]
      );
    }

    const updated = await queryOne(
      `SELECT id, customer_id, lead_id, customer_name AS customer, company, value, stage, probability, created_at, updated_at
       FROM deals WHERE id = ? AND workspace_id = ?`,
      [id, req.user.workspaceId]
    );
    return res.json({ deal: formatDealRow(updated) });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/deals/:id/stage
router.patch('/:id/stage', async (req, res, next) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid deal ID.' });
    }

    const stageCheck = validateEnumValue(req.body?.stage, VALID_DEAL_STAGES, {
      fieldName: 'Pipeline stage',
      required: true,
    });
    if (!stageCheck.ok) {
      return res.status(400).json({ error: stageCheck.error });
    }

    const existing = await queryOne('SELECT * FROM deals WHERE id = ? AND workspace_id = ?', [id, req.user.workspaceId]);
    if (!existing) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    const probInput =
      req.body?.probability !== undefined && req.body?.probability !== ''
        ? req.body.probability
        : getDefaultProbabilityForStage(stageCheck.value);
    const probCheck = parseDealProbability(probInput, stageCheck.value);
    if (!probCheck.ok) {
      return res.status(400).json({ error: probCheck.error });
    }

    const currency = req.user.workspace?.currency || 'USD';
    const now = new Date().toISOString();
    await execute('UPDATE deals SET stage = ?, probability = ?, updated_at = ? WHERE id = ? AND workspace_id = ?', [
      stageCheck.value,
      probCheck.value,
      now,
      id,
      req.user.workspaceId,
    ]);

    if (existing.stage !== stageCheck.value) {
      await execute(
        `INSERT INTO activities (workspace_id, user_id, type, title, subtitle, related_customer_id, related_lead_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          req.user.workspaceId,
          req.user.id,
          stageCheck.value === 'Won' ? 'deal_won' : 'proposal',
          stageCheck.value === 'Won'
            ? `Deal marked Won — ${existing.company}`
            : `Deal moved to ${stageCheck.value} — ${existing.company}`,
          `${existing.customer_name} · ${formatMoneyWithCurrency(existing.value, currency)}`,
          existing.customer_id || null,
          existing.lead_id || null,
          now,
        ]
      );
    }

    const updated = await queryOne(
      `SELECT id, customer_id, lead_id, customer_name AS customer, company, value, stage, probability, created_at, updated_at
       FROM deals WHERE id = ? AND workspace_id = ?`,
      [id, req.user.workspaceId]
    );
    return res.json({ deal: formatDealRow(updated) });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/deals/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid deal ID.' });
    }
    const result = await execute('DELETE FROM deals WHERE id = ? AND workspace_id = ?', [id, req.user.workspaceId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Deal not found.' });
    }
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
