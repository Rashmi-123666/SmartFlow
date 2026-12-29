import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';

const REQUIRED_TABLES = [
  'workspaces',
  'users',
  'customers',
  'leads',
  'deals',
  'follow_ups',
  'activities',
  'monthly_metrics',
];

let mode = 'uninitialized';
let mysqlPool = null;
let sqliteDb = null;
let initPromise = null;
let dbStatus = {
  database: 'uninitialized',
  databaseName: null,
  sslEnabled: false,
  rejectUnauthorized: false,
  caCertLoaded: false,
  schemaReady: false,
  tablesFound: [],
  missingTables: [...REQUIRED_TABLES],
  indexesReady: '0/0',
};

function isProductionEnv() {
  return process.env.NODE_ENV === 'production';
}

function shouldUseMysql() {
  return Boolean(process.env.DATABASE_URL?.trim() || process.env.DB_HOST?.trim());
}

function shouldUseSqliteFallback() {
  return !isProductionEnv() && process.env.USE_SQLITE === 'true';
}

function decodeSslCaBase64(base64Value) {
  const cleaned = String(base64Value || '').replace(/\s+/g, '');
  if (!cleaned) {
    return null;
  }

  // Validate Base64 characters before decoding so malformed secrets fail clearly.
  if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
    throw new Error('DB_SSL_CA_BASE64 is not valid Base64. Please provide the Base64-encoded TiDB CA certificate.');
  }

  const pem = Buffer.from(cleaned, 'base64').toString('utf8').trim();
  if (!pem.includes('-----BEGIN CERTIFICATE-----') || !pem.includes('-----END CERTIFICATE-----')) {
    throw new Error(
      'DB_SSL_CA_BASE64 did not decode to a valid PEM certificate (missing BEGIN/END CERTIFICATE headers).'
    );
  }

  return pem;
}

export function buildMysqlSslConfig({ isProduction, usingConnectionUrl, port, connectionUrl }) {
  const rawCa = process.env.DB_SSL_CA_BASE64?.trim() || '';
  const dbSslFlag = String(process.env.DB_SSL || '').trim().toLowerCase();

  if (usingConnectionUrl && connectionUrl) {
    let parsedUrl;
    try {
      parsedUrl = new URL(connectionUrl);
    } catch {
      throw new Error('DATABASE_URL is not a valid connection URL.');
    }
    const lowerSearch = parsedUrl.search.toLowerCase();
    if (lowerSearch.includes('rejectunauthorized=false') || lowerSearch.includes('ssl-mode=disabled')) {
      throw new Error('SSL certificate verification cannot be disabled in DATABASE_URL.');
    }
    if (!port && parsedUrl.port) {
      port = Number(parsedUrl.port);
    }
  }

  if (dbSslFlag === 'false') {
    if (isProduction || rawCa || Number(port) === 4000 || usingConnectionUrl) {
      throw new Error(
        'SSL certificate verification cannot be disabled (DB_SSL=false is not allowed in production, with DATABASE_URL, on port 4000, or when DB_SSL_CA_BASE64 is set).'
      );
    }
    return undefined;
  }

  const shouldEnableSsl = Boolean(
    rawCa || dbSslFlag === 'true' || usingConnectionUrl || Number(port) === 4000 || isProduction
  );

  if (!shouldEnableSsl) {
    return undefined;
  }

  const sslConfig = {
    minVersion: 'TLSv1.2',
    rejectUnauthorized: true,
  };

  if (rawCa) {
    sslConfig.ca = decodeSslCaBase64(rawCa);
  }

  return sslConfig;
}

export function buildMysqlConfig() {
  const isProduction = isProductionEnv();
  const databaseUrl = process.env.DATABASE_URL?.trim() || '';

  if (databaseUrl) {
    const ssl = buildMysqlSslConfig({
      isProduction,
      usingConnectionUrl: true,
      connectionUrl: databaseUrl,
    });
    return {
      uri: databaseUrl,
      waitForConnections: true,
      connectionLimit: 10,
      ...(ssl ? { ssl } : {}),
    };
  }

  const port = Number(process.env.DB_PORT || 3306);
  const ssl = buildMysqlSslConfig({
    isProduction,
    usingConnectionUrl: false,
    port,
  });

  return {
    host: process.env.DB_HOST?.trim(),
    port,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'smartflow_crm',
    waitForConnections: true,
    connectionLimit: 10,
    ...(ssl ? { ssl } : {}),
  };
}

const MYSQL_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS workspaces (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    slug VARCHAR(80) NOT NULL UNIQUE,
    industry VARCHAR(120) NOT NULL DEFAULT 'Digital Agency & Consulting',
    currency VARCHAR(16) NOT NULL DEFAULT 'USD',
    timezone VARCHAR(80) NOT NULL DEFAULT 'America/Los_Angeles',
    default_landing_view VARCHAR(40) NOT NULL DEFAULT 'dashboard',
    notify_overdue TINYINT(1) NOT NULL DEFAULT 1,
    notify_new_lead TINYINT(1) NOT NULL DEFAULT 1,
    notify_weekly_digest TINYINT(1) NOT NULL DEFAULT 0,
    created_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    workspace_id INT NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role_title VARCHAR(120) NOT NULL DEFAULT 'Founder & Account Lead',
    phone VARCHAR(40) NOT NULL DEFAULT '',
    token_version INT NOT NULL DEFAULT 1,
    created_at VARCHAR(40) NOT NULL,
    CONSTRAINT fk_users_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS customers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    workspace_id INT NOT NULL,
    owner_id INT NULL,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(160) NOT NULL,
    phone VARCHAR(40) NOT NULL DEFAULT '',
    company VARCHAR(140) NOT NULL,
    location VARCHAR(120) NOT NULL DEFAULT '',
    status VARCHAR(24) NOT NULL DEFAULT 'Active',
    notes TEXT,
    created_at VARCHAR(40) NOT NULL,
    CONSTRAINT fk_customers_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_customers_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS leads (
    id INT AUTO_INCREMENT PRIMARY KEY,
    workspace_id INT NOT NULL,
    owner_id INT NULL,
    name VARCHAR(120) NOT NULL,
    company VARCHAR(140) NOT NULL,
    email VARCHAR(160) NOT NULL,
    source VARCHAR(60) NOT NULL DEFAULT 'Website Form',
    estimated_value DECIMAL(12, 2) NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL DEFAULT 'New',
    notes TEXT,
    converted_customer_id INT NULL,
    created_at VARCHAR(40) NOT NULL,
    CONSTRAINT fk_leads_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_leads_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_leads_converted_customer FOREIGN KEY (converted_customer_id) REFERENCES customers(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS deals (
    id INT AUTO_INCREMENT PRIMARY KEY,
    workspace_id INT NOT NULL,
    owner_id INT NULL,
    customer_id INT NULL,
    lead_id INT NULL,
    customer_name VARCHAR(120) NOT NULL,
    company VARCHAR(140) NOT NULL,
    value DECIMAL(12, 2) NOT NULL DEFAULT 0,
    stage VARCHAR(32) NOT NULL DEFAULT 'New',
    probability INT NOT NULL DEFAULT 10,
    created_at VARCHAR(40) NOT NULL,
    updated_at VARCHAR(40) NOT NULL,
    CONSTRAINT fk_deals_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_deals_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_deals_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
    CONSTRAINT fk_deals_lead FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS follow_ups (
    id INT AUTO_INCREMENT PRIMARY KEY,
    workspace_id INT NOT NULL,
    owner_id INT NULL,
    customer_id INT NULL,
    lead_id INT NULL,
    title VARCHAR(180) NOT NULL,
    contact_label VARCHAR(180) NOT NULL,
    due_label VARCHAR(100) NOT NULL,
    due_at VARCHAR(40) NULL,
    category VARCHAR(24) NOT NULL DEFAULT 'upcoming',
    notes TEXT,
    completed TINYINT(1) NOT NULL DEFAULT 0,
    created_at VARCHAR(40) NOT NULL,
    CONSTRAINT fk_follow_ups_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_follow_ups_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_follow_ups_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
    CONSTRAINT fk_follow_ups_lead FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS activities (
    id INT AUTO_INCREMENT PRIMARY KEY,
    workspace_id INT NOT NULL,
    user_id INT NULL,
    type VARCHAR(32) NOT NULL DEFAULT 'general',
    title VARCHAR(200) NOT NULL,
    subtitle VARCHAR(220) NOT NULL DEFAULT '',
    related_customer_id INT NULL,
    related_lead_id INT NULL,
    created_at VARCHAR(40) NOT NULL,
    CONSTRAINT fk_activities_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_activities_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_activities_customer FOREIGN KEY (related_customer_id) REFERENCES customers(id) ON DELETE SET NULL,
    CONSTRAINT fk_activities_lead FOREIGN KEY (related_lead_id) REFERENCES leads(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS monthly_metrics (
    id INT AUTO_INCREMENT PRIMARY KEY,
    workspace_id INT NOT NULL,
    month_key VARCHAR(16) NOT NULL,
    month_label VARCHAR(16) NOT NULL,
    full_label VARCHAR(40) NOT NULL,
    new_leads INT NOT NULL DEFAULT 0,
    converted_leads INT NOT NULL DEFAULT 0,
    revenue DECIMAL(12, 2) NOT NULL DEFAULT 0,
    target_revenue DECIMAL(12, 2) NOT NULL DEFAULT 0,
    UNIQUE KEY uniq_workspace_month (workspace_id, month_key),
    CONSTRAINT fk_monthly_metrics_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
  )`,
];

const SQLITE_SCHEMA_SQL = `
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS workspaces (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    industry TEXT NOT NULL DEFAULT 'Digital Agency & Consulting',
    currency TEXT NOT NULL DEFAULT 'USD',
    timezone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
    default_landing_view TEXT NOT NULL DEFAULT 'dashboard',
    notify_overdue INTEGER NOT NULL DEFAULT 1,
    notify_new_lead INTEGER NOT NULL DEFAULT 1,
    notify_weekly_digest INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id INTEGER NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role_title TEXT NOT NULL DEFAULT 'Founder & Account Lead',
    phone TEXT NOT NULL DEFAULT '',
    token_version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id INTEGER NOT NULL,
    owner_id INTEGER NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL,
    location TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Active',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id INTEGER NOT NULL,
    owner_id INTEGER NULL,
    name TEXT NOT NULL,
    company TEXT NOT NULL,
    email TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'Website Form',
    estimated_value REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'New',
    notes TEXT DEFAULT '',
    converted_customer_id INTEGER NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (converted_customer_id) REFERENCES customers(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS deals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id INTEGER NOT NULL,
    owner_id INTEGER NULL,
    customer_id INTEGER NULL,
    lead_id INTEGER NULL,
    customer_name TEXT NOT NULL,
    company TEXT NOT NULL,
    value REAL NOT NULL DEFAULT 0,
    stage TEXT NOT NULL DEFAULT 'New',
    probability INTEGER NOT NULL DEFAULT 10,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
    FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS follow_ups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id INTEGER NOT NULL,
    owner_id INTEGER NULL,
    customer_id INTEGER NULL,
    lead_id INTEGER NULL,
    title TEXT NOT NULL,
    contact_label TEXT NOT NULL,
    due_label TEXT NOT NULL,
    due_at TEXT NULL,
    category TEXT NOT NULL DEFAULT 'upcoming',
    notes TEXT DEFAULT '',
    completed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
    FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS activities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id INTEGER NOT NULL,
    user_id INTEGER NULL,
    type TEXT NOT NULL DEFAULT 'general',
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    related_customer_id INTEGER NULL,
    related_lead_id INTEGER NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (related_customer_id) REFERENCES customers(id) ON DELETE SET NULL,
    FOREIGN KEY (related_lead_id) REFERENCES leads(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS monthly_metrics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id INTEGER NOT NULL,
    month_key TEXT NOT NULL,
    month_label TEXT NOT NULL,
    full_label TEXT NOT NULL,
    new_leads INTEGER NOT NULL DEFAULT 0,
    converted_leads INTEGER NOT NULL DEFAULT 0,
    revenue REAL NOT NULL DEFAULT 0,
    target_revenue REAL NOT NULL DEFAULT 0,
    UNIQUE (workspace_id, month_key),
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
  );
`;

async function initDatabaseInternal() {
  const isProduction = isProductionEnv();
  const hasMysqlConfig = shouldUseMysql();
  const allowSqliteFallback = shouldUseSqliteFallback();

  if (hasMysqlConfig) {
    try {
      const config = buildMysqlConfig();

      mysqlPool = mysql.createPool(config);
      for (const stmt of MYSQL_SCHEMA_STATEMENTS) {
        await mysqlPool.query(stmt);
      }
      await runMysqlAdditiveMigrations(mysqlPool);
      mode = 'mysql';
      const [dbRows] = await mysqlPool.query('SELECT DATABASE() AS db_name');
      const activeDbName = dbRows?.[0]?.db_name || null;
      const [tableRows] = await mysqlPool.query('SHOW TABLES');
      const existingTables = new Set(
        (Array.isArray(tableRows) ? tableRows : []).map((row) => String(Object.values(row)[0] || '').toLowerCase())
      );
      const foundTables = REQUIRED_TABLES.filter((t) => existingTables.has(t));
      const missingTables = REQUIRED_TABLES.filter((t) => !existingTables.has(t));

      const verifiedIndexCount = await verifyMysqlIndexes(mysqlPool);
      dbStatus = {
        database: 'mysql',
        databaseName: activeDbName,
        sslEnabled: Boolean(config.ssl),
        rejectUnauthorized: Boolean(config.ssl?.rejectUnauthorized),
        caCertLoaded: Boolean(config.ssl?.ca),
        schemaReady: missingTables.length === 0,
        tablesFound: foundTables,
        missingTables,
        indexesReady: `${verifiedIndexCount}/${WORKSPACE_INDEXES.length}`,
      };
      console.log(
        `Connected to MySQL/TiDB database "${activeDbName || 'unknown'}" (tables ready: ${foundTables.length}/${REQUIRED_TABLES.length}, indexes ready: ${dbStatus.indexesReady}, sslEnabled: ${dbStatus.sslEnabled}, rejectUnauthorized: ${dbStatus.rejectUnauthorized}, caCertLoaded: ${dbStatus.caCertLoaded}).`
      );
      return;
    } catch (err) {
      if (mysqlPool) {
        await mysqlPool.end().catch(() => {});
        mysqlPool = null;
      }

      if (isProduction || !allowSqliteFallback) {
        throw new Error(
          `Failed to connect to MySQL/TiDB database: ${err.message}. ` +
            (isProduction
              ? 'Application startup halted because SQLite fallback is disabled in production.'
              : 'Verify your DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_SSL, and DB_SSL_CA_BASE64 environment variables.')
        );
      }

      console.warn(
        `MySQL/TiDB connection failed in local development (${err.message}). Falling back to local SQLite because USE_SQLITE=true is explicitly set.`
      );
    }
  } else if (!allowSqliteFallback) {
    throw new Error(
      isProduction
        ? 'MySQL/TiDB database configuration is missing in production. Set DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_SSL=true, and DB_SSL_CA_BASE64.'
        : 'MySQL/TiDB database configuration is missing. Set DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_SSL=true, and DB_SSL_CA_BASE64.'
    );
  }

  if (isProduction || !allowSqliteFallback) {
    throw new Error('SQLite fallback is disabled. Configure MySQL/TiDB environment variables.');
  }

  const { DatabaseSync } = await import('node:sqlite');
  const configuredPath = process.env.SQLITE_DB_PATH?.trim();
  const dbPath = configuredPath ? path.resolve(configuredPath) : path.join(path.resolve(process.cwd(), 'data'), 'smartflow.db');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  sqliteDb = new DatabaseSync(dbPath);
  sqliteDb.exec(SQLITE_SCHEMA_SQL);
  runSqliteAdditiveMigrations(sqliteDb);
  mode = 'sqlite';
  const sqliteTables = sqliteDb
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all()
    .map((r) => String(r.name || '').toLowerCase());
  const sqliteSet = new Set(sqliteTables);
  const foundTables = REQUIRED_TABLES.filter((t) => sqliteSet.has(t));
  const missingTables = REQUIRED_TABLES.filter((t) => !sqliteSet.has(t));
  const verifiedSqliteIndexCount = verifySqliteIndexes(sqliteDb);
  dbStatus = {
    database: 'sqlite',
    databaseName: configuredPath ? path.basename(dbPath) : 'data/smartflow.db',
    sslEnabled: false,
    rejectUnauthorized: false,
    caCertLoaded: false,
    schemaReady: missingTables.length === 0,
    tablesFound: foundTables,
    missingTables,
    indexesReady: `${verifiedSqliteIndexCount}/${WORKSPACE_INDEXES.length}`,
  };
  console.log(`Using local SQLite relational database at ${dbStatus.databaseName} (indexes ready: ${dbStatus.indexesReady}, USE_SQLITE=true).`);
}

export const WORKSPACE_INDEXES = [
  { table: 'users', name: 'idx_users_workspace_id', columns: ['workspace_id'] },
  { table: 'customers', name: 'idx_customers_workspace_status_id', columns: ['workspace_id', 'status', 'id'] },
  { table: 'leads', name: 'idx_leads_workspace_status_id', columns: ['workspace_id', 'status', 'id'] },
  { table: 'deals', name: 'idx_deals_workspace_stage_id', columns: ['workspace_id', 'stage', 'id'] },
  { table: 'follow_ups', name: 'idx_follow_ups_workspace_completed_id', columns: ['workspace_id', 'completed', 'id'] },
  { table: 'follow_ups', name: 'idx_follow_ups_workspace_due_at', columns: ['workspace_id', 'completed', 'due_at'] },
  { table: 'activities', name: 'idx_activities_workspace_created_id', columns: ['workspace_id', 'created_at', 'id'] },
  { table: 'activities', name: 'idx_activities_workspace_customer', columns: ['workspace_id', 'related_customer_id', 'id'] },
  { table: 'activities', name: 'idx_activities_workspace_lead', columns: ['workspace_id', 'related_lead_id', 'id'] },
];

async function runMysqlAdditiveMigrations(pool) {
  const hasColumn = async (table, column) => {
    const [rows] = await pool.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [table, column]
    );
    return Array.isArray(rows) && rows.length > 0;
  };

  if (!(await hasColumn('users', 'token_version'))) {
    await pool.query('ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 1');
    console.log('Applied additive migration: added users.token_version column.');
  }

  if (!(await hasColumn('follow_ups', 'due_at'))) {
    await pool.query('ALTER TABLE follow_ups ADD COLUMN due_at VARCHAR(40) NULL');
    console.log('Applied additive migration: added follow_ups.due_at column.');
  }

  if (!(await hasColumn('deals', 'probability'))) {
    await pool.query('ALTER TABLE deals ADD COLUMN probability INT NOT NULL DEFAULT 10');
    await pool.query(
      `UPDATE deals
       SET probability = CASE stage
         WHEN 'New' THEN 10
         WHEN 'Contacted' THEN 25
         WHEN 'Qualified' THEN 50
         WHEN 'Proposal Sent' THEN 75
         WHEN 'Won' THEN 100
         WHEN 'Lost' THEN 0
         ELSE 10
       END`
    );
    console.log('Applied additive migration: added deals.probability column with stage defaults.');
  }

  for (const idx of WORKSPACE_INDEXES) {
    const [idxRows] = await pool.query(
      `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
      [idx.table, idx.name]
    );
    if (!Array.isArray(idxRows) || idxRows.length === 0) {
      await pool.query(`CREATE INDEX ${idx.name} ON ${idx.table} (${idx.columns.join(', ')})`);
      console.log(`Applied additive index migration: created ${idx.name} on ${idx.table} (${idx.columns.join(', ')}).`);
    }
  }
}

function runSqliteAdditiveMigrations(db) {
  const hasSqliteColumn = (table, column) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all();
    return cols.some((c) => String(c.name).toLowerCase() === column.toLowerCase());
  };

  if (!hasSqliteColumn('users', 'token_version')) {
    db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1');
  }

  if (!hasSqliteColumn('follow_ups', 'due_at')) {
    db.exec('ALTER TABLE follow_ups ADD COLUMN due_at TEXT NULL');
  }

  if (!hasSqliteColumn('deals', 'probability')) {
    db.exec('ALTER TABLE deals ADD COLUMN probability INTEGER NOT NULL DEFAULT 10');
    db.exec(
      `UPDATE deals
       SET probability = CASE stage
         WHEN 'New' THEN 10
         WHEN 'Contacted' THEN 25
         WHEN 'Qualified' THEN 50
         WHEN 'Proposal Sent' THEN 75
         WHEN 'Won' THEN 100
         WHEN 'Lost' THEN 0
         ELSE 10
       END`
    );
  }

  for (const idx of WORKSPACE_INDEXES) {
    db.exec(`CREATE INDEX IF NOT EXISTS ${idx.name} ON ${idx.table} (${idx.columns.join(', ')})`);
  }
}

async function verifyMysqlIndexes(pool) {
  let verified = 0;
  for (const idx of WORKSPACE_INDEXES) {
    const [rows] = await pool.query(
      `SELECT COLUMN_NAME, SEQ_IN_INDEX FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?
       ORDER BY SEQ_IN_INDEX ASC`,
      [idx.table, idx.name]
    );
    const actualCols = (Array.isArray(rows) ? rows : []).map((r) => String(r.COLUMN_NAME || '').toLowerCase());
    const matches =
      actualCols.length === idx.columns.length &&
      idx.columns.every((col, i) => actualCols[i] === col.toLowerCase());
    if (matches) verified += 1;
  }
  return verified;
}

function verifySqliteIndexes(db) {
  let verified = 0;
  for (const idx of WORKSPACE_INDEXES) {
    const rows = db.prepare(`PRAGMA index_info(${idx.name})`).all();
    const actualCols = rows
      .sort((a, b) => Number(a.seqno) - Number(b.seqno))
      .map((r) => String(r.name || '').toLowerCase());
    const matches =
      actualCols.length === idx.columns.length &&
      idx.columns.every((col, i) => actualCols[i] === col.toLowerCase());
    if (matches) verified += 1;
  }
  return verified;
}

export async function initDatabase() {
  if (!initPromise) {
    initPromise = initDatabaseInternal();
  }
  return initPromise;
}

export function getDbMode() {
  return mode;
}

export function getDbStatus() {
  return { ...dbStatus };
}

export async function closeDatabase() {
  if (mysqlPool) {
    const pool = mysqlPool;
    mysqlPool = null;
    await pool.end().catch(() => {});
  }
  if (sqliteDb) {
    try {
      sqliteDb.close();
    } catch {
      // ignore close errors on shutdown
    }
    sqliteDb = null;
  }
}

function normalizeValue(val) {
  if (val === undefined) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  return val;
}

export async function query(sql, params = []) {
  await initDatabase();
  const safeParams = params.map(normalizeValue);
  if (mode === 'mysql' && mysqlPool) {
    const [rows] = await mysqlPool.execute(sql, safeParams);
    return Array.isArray(rows) ? rows : [];
  }
  const stmt = sqliteDb.prepare(sql);
  return stmt.all(...safeParams);
}

export async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

export async function execute(sql, params = []) {
  await initDatabase();
  const safeParams = params.map(normalizeValue);
  if (mode === 'mysql' && mysqlPool) {
    const [result] = await mysqlPool.execute(sql, safeParams);
    return {
      insertId: Number(result.insertId || 0),
      affectedRows: Number(result.affectedRows || 0),
    };
  }
  const stmt = sqliteDb.prepare(sql);
  const result = stmt.run(...safeParams);
  return {
    insertId: Number(result.lastInsertRowid || 0),
    affectedRows: Number(result.changes || 0),
  };
}

let sqliteTxChain = Promise.resolve();

/**
 * Executes fn(tx) inside an ACID database transaction.
 * For MySQL/TiDB, uses a dedicated pooled connection.
 * For local SQLite, serializes transactions via a promise queue so concurrent
 * async handlers cannot collide on BEGIN IMMEDIATE.
 */
export async function withTransaction(fn) {
  await initDatabase();

  if (mode === 'mysql' && mysqlPool) {
    const conn = await mysqlPool.getConnection();
    const tx = {
      async query(sql, params = []) {
        const [rows] = await conn.execute(sql, params.map(normalizeValue));
        return Array.isArray(rows) ? rows : [];
      },
      async queryOne(sql, params = []) {
        const rows = await tx.query(sql, params);
        return rows.length > 0 ? rows[0] : null;
      },
      async execute(sql, params = []) {
        const [result] = await conn.execute(sql, params.map(normalizeValue));
        return {
          insertId: Number(result.insertId || 0),
          affectedRows: Number(result.affectedRows || 0),
        };
      },
    };

    try {
      await conn.beginTransaction();
      const output = await fn(tx);
      await conn.commit();
      return output;
    } catch (err) {
      await conn.rollback().catch(() => {});
      throw err;
    } finally {
      conn.release();
    }
  }

  let release;
  const prev = sqliteTxChain;
  sqliteTxChain = new Promise((resolve) => {
    release = resolve;
  });
  await prev;

  const tx = {
    async query(sql, params = []) {
      return sqliteDb.prepare(sql).all(...params.map(normalizeValue));
    },
    async queryOne(sql, params = []) {
      const rows = sqliteDb.prepare(sql).all(...params.map(normalizeValue));
      return rows.length > 0 ? rows[0] : null;
    },
    async execute(sql, params = []) {
      const result = sqliteDb.prepare(sql).run(...params.map(normalizeValue));
      return {
        insertId: Number(result.lastInsertRowid || 0),
        affectedRows: Number(result.changes || 0),
      };
    },
  };

  try {
    sqliteDb.exec('BEGIN IMMEDIATE');
    const output = await fn(tx);
    sqliteDb.exec('COMMIT');
    return output;
  } catch (err) {
    try {
      sqliteDb.exec('ROLLBACK');
    } catch {
      // ignore rollback errors if already rolled back
    }
    throw err;
  } finally {
    release();
  }
}
