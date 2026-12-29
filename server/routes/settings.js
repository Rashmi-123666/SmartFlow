import express from 'express';
import bcrypt from 'bcryptjs';
import { queryOne, execute } from '../db.js';
import { requireAuth, signAuthToken, setSessionCookie } from '../middleware/auth.js';
import {
  cleanText,
  isValidEmail,
  isValidTimezone,
  validateEnumValue,
  validatePassword,
} from '../utils/validation.js';

const router = express.Router();
router.use(requireAuth);

const VALID_CURRENCIES = new Set(['USD', 'INR', 'EUR', 'GBP']);
const VALID_LANDING_VIEWS = new Set(['dashboard', 'pipeline', 'follow-ups']);

// GET /api/settings
router.get('/', (req, res) => {
  res.json({
    profile: {
      fullName: req.user.fullName,
      email: req.user.email,
      roleTitle: req.user.roleTitle,
      phone: req.user.phone,
    },
    business: {
      name: req.user.workspace.name,
      industry: req.user.workspace.industry,
      currency: req.user.workspace.currency,
      timezone: req.user.workspace.timezone,
    },
    preferences: {
      workspaceSlug: req.user.workspace.slug,
      defaultLandingView: req.user.workspace.defaultLandingView,
      notifyOverdue: req.user.workspace.notifyOverdue,
      notifyNewLead: req.user.workspace.notifyNewLead,
      notifyWeeklyDigest: req.user.workspace.notifyWeeklyDigest,
    },
  });
});

// PUT /api/settings/profile
router.put('/profile', async (req, res, next) => {
  try {
    const fullName = cleanText(req.body?.fullName, 120);
    const email = cleanText(req.body?.email, 160).toLowerCase();
    const roleTitle = cleanText(req.body?.roleTitle, 120);
    const phone = cleanText(req.body?.phone, 40);

    if (!fullName || !isValidEmail(email)) {
      return res.status(400).json({ error: 'Valid full name and email address are required.' });
    }

    const conflict = await queryOne('SELECT id FROM users WHERE email = ? AND id != ?', [email, req.user.id]);
    if (conflict) {
      return res.status(409).json({ error: 'That email address is already used by another account.' });
    }

    await execute('UPDATE users SET full_name = ?, email = ?, role_title = ?, phone = ? WHERE id = ? AND workspace_id = ?', [
      fullName,
      email,
      roleTitle,
      phone,
      req.user.id,
      req.user.workspaceId,
    ]);

    return res.json({
      ok: true,
      profile: { fullName, email, roleTitle, phone },
      message: 'User profile updated.',
    });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/settings/business
router.put('/business', async (req, res, next) => {
  try {
    const name = cleanText(req.body?.name, 120);
    const industry = cleanText(req.body?.industry, 120) || 'Digital Agency & Consulting';
    const timezone = cleanText(req.body?.timezone, 80) || 'America/Los_Angeles';

    if (!name) {
      return res.status(400).json({ error: 'Business name is required.' });
    }

    const currencyCheck = validateEnumValue(req.body?.currency, VALID_CURRENCIES, {
      defaultValue: 'USD',
      fieldName: 'Currency',
    });
    if (!currencyCheck.ok) {
      return res.status(400).json({ error: currencyCheck.error });
    }

    if (!isValidTimezone(timezone)) {
      return res.status(400).json({ error: 'Please provide a valid IANA timezone (for example, UTC or Asia/Kolkata).' });
    }

    await execute('UPDATE workspaces SET name = ?, industry = ?, currency = ?, timezone = ? WHERE id = ?', [
      name,
      industry,
      currencyCheck.value,
      timezone,
      req.user.workspaceId,
    ]);

    return res.json({
      ok: true,
      business: { name, industry, currency: currencyCheck.value, timezone },
      message: 'Business information saved.',
    });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/settings/preferences
router.put('/preferences', async (req, res, next) => {
  try {
    const landingCheck = validateEnumValue(req.body?.defaultLandingView, VALID_LANDING_VIEWS, {
      defaultValue: 'dashboard',
      fieldName: 'Default landing view',
    });
    if (!landingCheck.ok) {
      return res.status(400).json({ error: landingCheck.error });
    }

    const notifyOverdue = req.body?.notifyOverdue ? 1 : 0;
    const notifyNewLead = req.body?.notifyNewLead ? 1 : 0;
    const notifyWeeklyDigest = req.body?.notifyWeeklyDigest ? 1 : 0;

    await execute(
      `UPDATE workspaces
       SET default_landing_view = ?, notify_overdue = ?, notify_new_lead = ?, notify_weekly_digest = ?
       WHERE id = ?`,
      [landingCheck.value, notifyOverdue, notifyNewLead, notifyWeeklyDigest, req.user.workspaceId]
    );

    return res.json({
      ok: true,
      preferences: {
        workspaceSlug: req.user.workspace.slug,
        defaultLandingView: landingCheck.value,
        notifyOverdue: Boolean(notifyOverdue),
        notifyNewLead: Boolean(notifyNewLead),
        notifyWeeklyDigest: Boolean(notifyWeeklyDigest),
      },
      message: 'Account & notification preferences saved (email delivery is not connected yet).',
    });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/settings/password
// Increments token_version to invalidate all previously issued tokens, then returns a fresh token.
router.put('/password', async (req, res, next) => {
  try {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = req.body?.newPassword;

    if (!currentPassword) {
      return res.status(400).json({ error: 'Please enter your current password.' });
    }
    const pwError = validatePassword(newPassword, { label: 'New password' });
    if (pwError) {
      return res.status(400).json({ error: pwError });
    }

    const row = await queryOne('SELECT password_hash, token_version FROM users WHERE id = ? AND workspace_id = ?', [
      req.user.id,
      req.user.workspaceId,
    ]);
    if (!row) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const valid = await bcrypt.compare(currentPassword, row.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const hash = await bcrypt.hash(newPassword, 10);
    const nextTokenVersion = Number(row.token_version || 1) + 1;

    await execute('UPDATE users SET password_hash = ?, token_version = ? WHERE id = ? AND workspace_id = ?', [
      hash,
      nextTokenVersion,
      req.user.id,
      req.user.workspaceId,
    ]);

    const newToken = signAuthToken({
      userId: req.user.id,
      workspaceId: req.user.workspaceId,
      tokenVersion: nextTokenVersion,
    });
    setSessionCookie(req, res, newToken);

    return res.json({
      ok: true,
      token: newToken,
      message: 'Password updated successfully. Other active sessions have been signed out.',
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
