import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { queryOne } from '../db.js';

const COOKIE_NAME = 'smartflow_session';

let devFallbackSecret = null;

function getJwtSecret() {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret) {
    return envSecret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'JWT_SECRET environment variable is missing in production. Set a strong JWT_SECRET before starting the server.'
    );
  }
  if (!devFallbackSecret) {
    devFallbackSecret = crypto.randomBytes(32).toString('hex');
    console.warn(
      'JWT_SECRET is not set; using a temporary in-memory secret for local development. Sessions will reset on restart.'
    );
  }
  return devFallbackSecret;
}

export function assertJwtSecretConfigured() {
  getJwtSecret();
}

export function signAuthToken(payload) {
  const tokenPayload = {
    userId: payload.userId,
    workspaceId: payload.workspaceId,
    tv: Number(payload.tokenVersion ?? 1),
  };
  return jwt.sign(tokenPayload, getJwtSecret(), { algorithm: 'HS256', expiresIn: '7d' });
}

export function verifyAuthToken(token) {
  return jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
}

export function extractRequestToken(req) {
  const authHeader = String(req.headers.authorization || '');
  if (authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), usedCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[COOKIE_NAME]) {
    return { token: cookies[COOKIE_NAME], usedCookie: true };
  }
  return { token: '', usedCookie: false };
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  cookieHeader.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  });
  return cookies;
}

export function isHttpsRequest(req) {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return Boolean(req.secure || forwardedProto === 'https');
}

export function setSessionCookie(req, res, token) {
  if (!isHttpsRequest(req)) return;
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(req, res) {
  if (!isHttpsRequest(req)) return;
  res.cookie(COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 0,
    path: '/',
  });
}

function isOriginTrustedForCookieMutation(req) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  if (req.headers['x-requested-with'] === 'SmartFlow') return true;
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function requireAuth(req, res, next) {
  try {
    const { token, usedCookie } = extractRequestToken(req);

    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }

    if (usedCookie && !isOriginTrustedForCookieMutation(req)) {
      return res.status(403).json({ error: 'Request origin check failed.' });
    }

    const decoded = verifyAuthToken(token);
    const user = await queryOne(
      `SELECT u.id, u.workspace_id, u.full_name, u.email, u.role_title, u.phone, u.token_version,
              w.name AS workspace_name, w.slug AS workspace_slug, w.industry, w.currency,
              w.timezone, w.default_landing_view, w.notify_overdue, w.notify_new_lead, w.notify_weekly_digest
       FROM users u
       INNER JOIN workspaces w ON w.id = u.workspace_id
       WHERE u.id = ? AND u.workspace_id = ?`,
      [decoded.userId, decoded.workspaceId]
    );

    if (!user) {
      return res.status(401).json({ error: 'Session is no longer valid. Please sign in again.' });
    }

    const currentVersion = Number(user.token_version || 1);
    const tokenVersion = decoded.tv !== undefined ? Number(decoded.tv) : 1;
    if (!Number.isInteger(tokenVersion) || tokenVersion !== currentVersion) {
      return res.status(401).json({ error: 'Session has been invalidated. Please sign in again.' });
    }

    req.user = {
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
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session token. Please sign in.' });
  }
}
