import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { createTempDbPath, removeDbFiles, configureIsolatedEnv } from '../helpers/testApp.js';

describe('database migrations, transactions & production fail-fast tests', () => {
  it('applies additive token_version column and workspace indexes idempotently on legacy schema', () => {
    const dbPath = createTempDbPath('smartflow-legacy-mig');
    try {
      const legacy = new DatabaseSync(dbPath);
      legacy.exec(`
        CREATE TABLE workspaces (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
          industry TEXT NOT NULL DEFAULT 'Agency', currency TEXT NOT NULL DEFAULT 'USD',
          timezone TEXT NOT NULL DEFAULT 'UTC', default_landing_view TEXT NOT NULL DEFAULT 'dashboard',
          notify_overdue INTEGER NOT NULL DEFAULT 1, notify_new_lead INTEGER NOT NULL DEFAULT 1,
          notify_weekly_digest INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
        );
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT, workspace_id INTEGER NOT NULL,
          full_name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
          role_title TEXT NOT NULL DEFAULT 'Owner', phone TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
        INSERT INTO workspaces (name, slug, created_at) VALUES ('Legacy Co', 'legacy-co', '2026-01-01T00:00:00.000Z');
        INSERT INTO users (workspace_id, full_name, email, password_hash, created_at)
          VALUES (1, 'Legacy Owner', 'legacy@example.test', 'hash', '2026-01-01T00:00:00.000Z');
      `);
      legacy.close();

      const script = `
        process.env.NODE_ENV = 'test';
        process.env.USE_SQLITE = 'true';
        process.env.SQLITE_DB_PATH = ${JSON.stringify(dbPath)};
        delete process.env.DB_HOST;
        delete process.env.DATABASE_URL;
        const { initDatabase, queryOne, getDbStatus, closeDatabase, WORKSPACE_INDEXES } = await import('./server/db.js');
        await initDatabase();
        await initDatabase();
        const user = await queryOne('SELECT email, token_version FROM users WHERE id = 1');
        if (!user || user.token_version !== 1) throw new Error('token_version not migrated');
        const status = getDbStatus();
        if (status.indexesReady !== WORKSPACE_INDEXES.length + '/' + WORKSPACE_INDEXES.length) {
          throw new Error('indexes not ready: ' + status.indexesReady);
        }
        await closeDatabase();
      `;
      const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr || result.stdout);
    } finally {
      removeDbFiles(dbPath);
    }
  });

  it('rolls back all changes inside withTransaction when an error is thrown', async () => {
    const dbPath = createTempDbPath('smartflow-tx-rollback');
    configureIsolatedEnv({ dbPath });
    const db = await import('../../server/db.js');
    try {
      await db.initDatabase();
      const wsRes = await db.execute(
        `INSERT INTO workspaces (name, slug, created_at) VALUES (?, ?, ?)`,
        ['Rollback Co', 'rollback-co', '2026-12-26T00:00:00.000Z']
      );
      const wsId = wsRes.insertId;

      await assert.rejects(
        () =>
          db.withTransaction(async (tx) => {
            await tx.execute(
              `INSERT INTO customers (workspace_id, name, email, company, status, created_at)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [wsId, 'Ghost Client', 'ghost@example.test', 'Ghost Co', 'Active', '2026-12-26T00:00:00.000Z']
            );
            throw new Error('SIMULATED_FAILURE');
          }),
        /SIMULATED_FAILURE/
      );

      const rows = await db.query('SELECT id FROM customers WHERE workspace_id = ? AND email = ?', [
        wsId,
        'ghost@example.test',
      ]);
      assert.equal(rows.length, 0);
    } finally {
      await db.closeDatabase();
      removeDbFiles(dbPath);
    }
  });

  it('fails fast in production when JWT_SECRET is missing or USE_SQLITE=true without MySQL/TiDB', () => {
    const missingSecret = spawnSync(process.execPath, ['server.ts'], {
      env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: '', USE_SQLITE: 'true', DB_HOST: '', DATABASE_URL: '' },
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.notEqual(missingSecret.status, 0);

    const blockedSqlite = spawnSync(process.execPath, ['server.ts'], {
      env: {
        ...process.env,
        NODE_ENV: 'production',
        JWT_SECRET: 'ephemeral-test-placeholder-0123456789abcdef',
        USE_SQLITE: 'true',
        DB_HOST: '',
        DATABASE_URL: '',
      },
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.notEqual(blockedSqlite.status, 0);
    assert.match((blockedSqlite.stderr || '') + (blockedSqlite.stdout || ''), /missing|SQLite/i);
  });
});
