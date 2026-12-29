import express from 'express';
import { query, queryOne, execute } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { cleanText, parsePositiveIntId, validateEnumValue } from '../utils/validation.js';
import {
  deriveFollowUpCategory,
  enrichFollowUpRow,
  formatDueLabelInTz,
  parseDueAtToUtcIso,
} from '../utils/scheduling.js';

const router = express.Router();
router.use(requireAuth);

const VALID_CATEGORIES = new Set(['overdue', 'today', 'upcoming']);

async function validateWorkspaceLinks({ workspaceId, customerIdRaw, leadIdRaw }) {
  let customerId = null;
  if (customerIdRaw !== undefined && customerIdRaw !== null && customerIdRaw !== '') {
    const cid = parsePositiveIntId(customerIdRaw);
    if (!cid) return { ok: false, error: 'Invalid customer ID.' };
    const found = await queryOne('SELECT id FROM customers WHERE id = ? AND workspace_id = ?', [cid, workspaceId]);
    if (!found) return { ok: false, error: 'Linked customer not found in workspace.' };
    customerId = cid;
  }

  let leadId = null;
  if (leadIdRaw !== undefined && leadIdRaw !== null && leadIdRaw !== '') {
    const lid = parsePositiveIntId(leadIdRaw);
    if (!lid) return { ok: false, error: 'Invalid lead ID.' };
    const found = await queryOne('SELECT id FROM leads WHERE id = ? AND workspace_id = ?', [lid, workspaceId]);
    if (!found) return { ok: false, error: 'Linked lead not found in workspace.' };
    leadId = lid;
  }

  return { ok: true, customerId, leadId };
}

// GET /api/follow-ups
router.get('/', async (req, res, next) => {
  try {
    const tz = req.user.workspace?.timezone || 'UTC';
    const rows = await query(
      `SELECT id, customer_id, lead_id, title, contact_label AS contact, due_label AS datetime, due_at, category, notes, completed, created_at
       FROM follow_ups
       WHERE workspace_id = ?
       ORDER BY completed ASC, CASE WHEN due_at IS NULL THEN 1 ELSE 0 END ASC, due_at ASC, id DESC`,
      [req.user.workspaceId]
    );
    const now = new Date();
    return res.json({
      timezone: tz,
      followUps: rows.map((r) => enrichFollowUpRow(r, tz, now)),
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/follow-ups
router.post('/', async (req, res, next) => {
  try {
    const tz = req.user.workspace?.timezone || 'UTC';
    const title = cleanText(req.body?.title, 180);
    const contact = cleanText(req.body?.contact, 180);
    const rawDatetime = cleanText(req.body?.datetime, 100);
    const notes = cleanText(req.body?.notes, 1000) || 'Scheduled follow-up task.';

    const dueAtCheck = parseDueAtToUtcIso(req.body?.dueAt ?? req.body?.due_at, tz);
    if (!dueAtCheck.ok) {
      return res.status(400).json({ error: dueAtCheck.error });
    }
    const dueAt = dueAtCheck.value;

    const categoryCheck = validateEnumValue(req.body?.category, VALID_CATEGORIES, {
      defaultValue: 'upcoming',
      fieldName: 'Follow-up category',
    });
    if (!categoryCheck.ok) {
      return res.status(400).json({ error: categoryCheck.error });
    }

    const linkCheck = await validateWorkspaceLinks({
      workspaceId: req.user.workspaceId,
      customerIdRaw: req.body?.customerId ?? req.body?.customer_id,
      leadIdRaw: req.body?.leadId ?? req.body?.lead_id,
    });
    if (!linkCheck.ok) {
      return res.status(400).json({ error: linkCheck.error });
    }

    const dueLabel = dueAt ? formatDueLabelInTz(dueAt, tz) : rawDatetime;
    const effectiveCategory = dueAt
      ? deriveFollowUpCategory({ dueAt, fallbackCategory: categoryCheck.value, timezone: tz })
      : categoryCheck.value;

    if (!title || !contact || !dueLabel) {
      return res.status(400).json({ error: 'Task title, contact, and date/time are required.' });
    }

    const now = new Date().toISOString();
    const result = await execute(
      `INSERT INTO follow_ups (workspace_id, owner_id, customer_id, lead_id, title, contact_label, due_label, due_at, category, notes, completed, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [
        req.user.workspaceId,
        req.user.id,
        linkCheck.customerId,
        linkCheck.leadId,
        title,
        contact,
        dueLabel,
        dueAt,
        effectiveCategory,
        notes,
        now,
      ]
    );

    await execute(
      `INSERT INTO activities (workspace_id, user_id, type, title, subtitle, related_customer_id, related_lead_id, created_at)
       VALUES (?, ?, 'follow_up', ?, ?, ?, ?, ?)`,
      [
        req.user.workspaceId,
        req.user.id,
        `Follow-up scheduled — ${title}`,
        `${contact} · ${dueLabel}`,
        linkCheck.customerId,
        linkCheck.leadId,
        now,
      ]
    );

    const created = await queryOne(
      `SELECT id, customer_id, lead_id, title, contact_label AS contact, due_label AS datetime, due_at, category, notes, completed, created_at
       FROM follow_ups WHERE id = ? AND workspace_id = ?`,
      [result.insertId, req.user.workspaceId]
    );
    return res.status(201).json({ followUp: enrichFollowUpRow(created, tz) });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/follow-ups/:id (edit follow-up including due_at scheduling)
router.put('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid follow-up ID.' });
    }

    const existing = await queryOne('SELECT * FROM follow_ups WHERE id = ? AND workspace_id = ?', [
      id,
      req.user.workspaceId,
    ]);
    if (!existing) {
      return res.status(404).json({ error: 'Follow-up not found.' });
    }

    const tz = req.user.workspace?.timezone || 'UTC';
    const title = cleanText(req.body?.title, 180);
    const contact = cleanText(req.body?.contact, 180);
    const rawDatetime = cleanText(req.body?.datetime, 100);
    const notes = cleanText(req.body?.notes, 1000) || existing.notes || '';

    const hasDueAtField =
      Object.prototype.hasOwnProperty.call(req.body || {}, 'dueAt') ||
      Object.prototype.hasOwnProperty.call(req.body || {}, 'due_at');

    let dueAt = existing.due_at || null;
    if (hasDueAtField) {
      const dueAtCheck = parseDueAtToUtcIso(req.body?.dueAt ?? req.body?.due_at, tz);
      if (!dueAtCheck.ok) {
        return res.status(400).json({ error: dueAtCheck.error });
      }
      dueAt = dueAtCheck.value;
    }

    const categoryCheck = validateEnumValue(req.body?.category, VALID_CATEGORIES, {
      defaultValue: existing.category || 'upcoming',
      fieldName: 'Follow-up category',
    });
    if (!categoryCheck.ok) {
      return res.status(400).json({ error: categoryCheck.error });
    }

    const customerIdInput =
      Object.prototype.hasOwnProperty.call(req.body || {}, 'customerId') ||
      Object.prototype.hasOwnProperty.call(req.body || {}, 'customer_id')
        ? req.body?.customerId ?? req.body?.customer_id
        : existing.customer_id;
    const leadIdInput =
      Object.prototype.hasOwnProperty.call(req.body || {}, 'leadId') ||
      Object.prototype.hasOwnProperty.call(req.body || {}, 'lead_id')
        ? req.body?.leadId ?? req.body?.lead_id
        : existing.lead_id;

    const linkCheck = await validateWorkspaceLinks({
      workspaceId: req.user.workspaceId,
      customerIdRaw: customerIdInput,
      leadIdRaw: leadIdInput,
    });
    if (!linkCheck.ok) {
      return res.status(400).json({ error: linkCheck.error });
    }

    const dueLabel = dueAt ? formatDueLabelInTz(dueAt, tz) : rawDatetime || existing.due_label;
    const effectiveCategory = dueAt
      ? deriveFollowUpCategory({ dueAt, fallbackCategory: categoryCheck.value, timezone: tz })
      : categoryCheck.value;

    if (!title || !contact || !dueLabel) {
      return res.status(400).json({ error: 'Task title, contact, and date/time are required.' });
    }

    await execute(
      `UPDATE follow_ups
       SET customer_id = ?, lead_id = ?, title = ?, contact_label = ?, due_label = ?, due_at = ?, category = ?, notes = ?
       WHERE id = ? AND workspace_id = ?`,
      [
        linkCheck.customerId,
        linkCheck.leadId,
        title,
        contact,
        dueLabel,
        dueAt,
        effectiveCategory,
        notes,
        id,
        req.user.workspaceId,
      ]
    );

    const updated = await queryOne(
      `SELECT id, customer_id, lead_id, title, contact_label AS contact, due_label AS datetime, due_at, category, notes, completed, created_at
       FROM follow_ups WHERE id = ? AND workspace_id = ?`,
      [id, req.user.workspaceId]
    );
    return res.json({ followUp: enrichFollowUpRow(updated, tz) });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/follow-ups/:id/toggle
router.patch('/:id/toggle', async (req, res, next) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid follow-up ID.' });
    }

    const existing = await queryOne('SELECT * FROM follow_ups WHERE id = ? AND workspace_id = ?', [
      id,
      req.user.workspaceId,
    ]);
    if (!existing) {
      return res.status(404).json({ error: 'Follow-up not found.' });
    }

    const nextCompleted =
      typeof req.body?.completed === 'boolean' ? (req.body.completed ? 1 : 0) : existing.completed ? 0 : 1;

    await execute('UPDATE follow_ups SET completed = ? WHERE id = ? AND workspace_id = ?', [
      nextCompleted,
      id,
      req.user.workspaceId,
    ]);

    const tz = req.user.workspace?.timezone || 'UTC';
    const updated = await queryOne(
      `SELECT id, customer_id, lead_id, title, contact_label AS contact, due_label AS datetime, due_at, category, notes, completed, created_at
       FROM follow_ups WHERE id = ? AND workspace_id = ?`,
      [id, req.user.workspaceId]
    );
    return res.json({ followUp: enrichFollowUpRow(updated, tz) });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/follow-ups/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid follow-up ID.' });
    }
    const result = await execute('DELETE FROM follow_ups WHERE id = ? AND workspace_id = ?', [id, req.user.workspaceId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Follow-up not found.' });
    }
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
