import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

export function createTempDbPath(prefix = 'smartflow-test') {
  const unique = `${prefix}-${process.pid}-${crypto.randomBytes(6).toString('hex')}.db`;
  return path.join(os.tmpdir(), unique);
}

export function removeDbFiles(dbPath) {
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    try {
      fs.unlinkSync(`${dbPath}${suffix}`);
    } catch {
      // ignore missing file
    }
  }
}

/**
 * Configures an isolated temporary SQLite environment BEFORE importing server modules.
 * Guarantees tests never connect to TiDB/MySQL or inherit GEMINI_API_KEY.
 */
export function configureIsolatedEnv({ dbPath, nodeEnv = 'test', geminiApiKey = '' } = {}) {
  process.env.NODE_ENV = nodeEnv;
  process.env.USE_SQLITE = 'true';
  process.env.SQLITE_DB_PATH = dbPath;
  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
  delete process.env.DB_HOST;
  delete process.env.DATABASE_URL;
  delete process.env.DB_USER;
  delete process.env.DB_PASSWORD;
  delete process.env.DB_NAME;
  delete process.env.DB_SSL_CA_BASE64;
  if (geminiApiKey) {
    process.env.GEMINI_API_KEY = geminiApiKey;
  } else {
    delete process.env.GEMINI_API_KEY;
  }
}

export async function startIsolatedTestServer({ prefix = 'smartflow-int', requestLogWrite = () => {} } = {}) {
  const dbPath = createTempDbPath(prefix);
  configureIsolatedEnv({ dbPath });

  const db = await import('../../server/db.js');
  const { createApiApp } = await import('../../server/app.js');

  await db.initDatabase();
  const app = createApiApp({ requestLogWrite });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function request(urlPath, { method = 'GET', token, body, headers = {} } = {}) {
    const reqHeaders = { ...headers };
    if (token) reqHeaders.Authorization = `Bearer ${token}`;
    if (body !== undefined && typeof body !== 'string' && !reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: reqHeaders,
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, headers: res.headers, text, json };
  }

  async function registerUser({ fullName, companyName, email, password = 'TestPassword123!', seedSampleData = false } = {}) {
    const uniqueEmail = email || `user-${crypto.randomBytes(4).toString('hex')}@example.test`;
    const res = await request('/api/auth/register', {
      method: 'POST',
      body: {
        fullName: fullName || 'Test User',
        companyName: companyName || 'Test Workspace',
        email: uniqueEmail,
        password,
        seedSampleData,
      },
    });
    if (res.status !== 201) {
      throw new Error(`registerUser helper failed with status ${res.status}`);
    }
    return {
      user: res.json.user,
      token: res.json.token,
      email: uniqueEmail,
      password,
    };
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    await db.closeDatabase();
    removeDbFiles(dbPath);
  }

  return { db, dbPath, baseUrl, request, registerUser, close };
}
