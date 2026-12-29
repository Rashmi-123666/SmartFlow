import express from 'express';
import bcrypt from 'bcryptjs';
import { queryOne, execute, withTransaction } from '../db.js';
import { seedWorkspaceStarterData } from '../seed.js';
import {
  signAuthToken,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  extractRequestToken,
  verifyAuthToken,
} from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { cleanText, isValidEmail, validatePassword } from '../utils/validation.js';

const router = express.Router();

const loginRateLimit = createRateLimiter({
  name: 'auth-login',
  windowMs: 60 * 1000,
  max: 10,
  message: 'Too many sign-in attempts. Please wait a minute and try again.',
});

const registerRateLimit = createRateLimiter({
  name: 'auth-register',
  windowMs: 60 * 1000,
  max: 5,
  message: 'Too many registration attempts. Please wait a minute and try again.',
});

const forgotRateLimit = createRateLimiter({
  name: 'auth-forgot',
  windowMs: 60 * 1000,
  max: 5,
  message: 'Too many password reset requests. Please wait a minute and try again.',
});

function makeSlug(name) {
  const base = String(name || 'smartflow')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${base || 'workspace'}-${suffix}`;
}

function isDuplicateKeyError(err) {
  return (
    err?.code === 'ER_DUP_ENTRY' ||
    err?.errno === 1062 ||
    String(err?.message || '').toLowerCase().includes('unique constraint')
  );
}

// POST /api/auth/register
router.post('/register', registerRateLimit, async (req, res, next) => {
  try {
    const fullName = cleanText(req.body?.fullName, 120);
    const email = cleanText(req.body?.email, 160).toLowerCase();
    const password = req.body?.password;
    const companyName = cleanText(req.body?.companyName, 120) || 'My Workspace';
    const seedSampleData = req.body?.seedSampleData !== false;

    if (!fullName) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    const pwError = validatePassword(password);
    if (pwError) {
      return res.status(400).json({ error: pwError });
    }

    const existing = await queryOne('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const now = new Date().toISOString();
    const workspaceSlug = makeSlug(companyName);

    const { workspaceId, userId } = await withTransaction(async (tx) => {
      const wsResult = await tx.execute(
        `INSERT INTO workspaces (name, slug, industry, currency, timezone, default_landing_view, notify_overdue, notify_new_lead, notify_weekly_digest, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, 1, 0, ?)`,
        [companyName, workspaceSlug, 'Digital Agency & Consulting', 'USD', 'America/Los_Angeles', 'dashboard', now]
      );
      const createdWsId = wsResult.insertId;

      const userResult = await tx.execute(
        `INSERT INTO users (workspace_id, full_name, email, password_hash, role_title, phone, token_version, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
        [createdWsId, fullName, email, passwordHash, 'Founder & Account Lead', '', now]
      );
      const createdUserId = userResult.insertId;

      if (seedSampleData) {
        await seedWorkspaceStarterData(createdWsId, createdUserId, tx);
      }

      return { workspaceId: createdWsId, userId: createdUserId };
    });

    const token = signAuthToken({ userId, workspaceId, tokenVersion: 1 });
    setSessionCookie(req, res, token);

    return res.status(201).json({
      token,
      user: {
        id: userId,
        workspaceId,
        fullName,
        email,
        roleTitle: 'Founder & Account Lead',
        phone: '',
        workspace: {
          id: workspaceId,
          name: companyName,
          slug: workspaceSlug,
          industry: 'Digital Agency & Consulting',
          currency: 'USD',
          timezone: 'America/Los_Angeles',
          defaultLandingView: 'dashboard',
          notifyOverdue: true,
          notifyNewLead: true,
          notifyWeeklyDigest: false,
        },
      },
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    return next(err);
  }
});

// POST /api/auth/login
router.post('/login', loginRateLimit, async (req, res, next) => {
  try {
    const email = cleanText(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password || Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({ error: 'Please enter both a valid email address and password.' });
    }

    const user = await queryOne(
      `SELECT u.id, u.workspace_id, u.full_name, u.email, u.password_hash, u.role_title, u.phone, u.token_version,
              w.name AS workspace_name, w.slug AS workspace_slug, w.industry, w.currency,
              w.timezone, w.default_landing_view, w.notify_overdue, w.notify_new_lead, w.notify_weekly_digest
       FROM users u
       INNER JOIN workspaces w ON w.id = u.workspace_id
       WHERE u.email = ?`,
      [email]
    );

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signAuthToken({
      userId: Number(user.id),
      workspaceId: Number(user.workspace_id),
      tokenVersion: Number(user.token_version || 1),
    });
    setSessionCookie(req, res, token);

    return res.json({
      token,
      user: {
        id: Number(user.id),
        workspaceId: Number(user.workspace_id),
        fullName: user.full_name,
        email: user.email,
        roleTitle: user.role_title,
        phone: user.phone || '',
        workspace: {
          id: Number(user.workspace_id),
          name: user.workspace_name,
          slug: user.workspace_slug,
          industry: user.industry,
          currency: user.currency,
          timezone: user.timezone,
          defaultLandingView: user.default_landing_view,
          notifyOverdue: Boolean(user.notify_overdue),
          notifyNewLead: Boolean(user.notify_new_lead),
          notifyWeeklyDigest: Boolean(user.notify_weekly_digest),
        },
      },
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/logout
// Increments token_version when a valid session token is presented so both
// the cleared cookie AND any copied Bearer JWT are immediately invalidated.
router.post('/logout', async (req, res) => {
  try {
    const { token } = extractRequestToken(req);
    if (token) {
      const decoded = verifyAuthToken(token);
      if (decoded?.userId && decoded?.workspaceId) {
        await execute(
          'UPDATE users SET token_version = token_version + 1 WHERE id = ? AND workspace_id = ?',
          [decoded.userId, decoded.workspaceId]
        );
      }
    }
  } catch {
    // Expired or invalid tokens still safely clear cookies below.
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// POST /api/auth/forgot-password
router.post('/forgot-password', forgotRateLimit, async (req, res) => {
  const email = cleanText(req.body?.email, 160).toLowerCase();
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Please enter the email address associated with your account.' });
  }
  return res.status(501).json({
    error: 'Automated password reset emails are not configured yet. Please change your password from Settings while signed in.',
  });
});

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

export default router;
