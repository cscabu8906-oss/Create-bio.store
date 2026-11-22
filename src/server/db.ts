import './env';
import Database from 'better-sqlite3';
import fs from 'fs';
import mysql, { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import path from 'path';
import { BIODATA_TEMPLATES } from '../data/templates';
import { getPersistentStorageRoot, isPathOutsideGitRepo } from './env';

const mysqlHost = (process.env.MYSQL_HOST || process.env.DB_HOST || '').trim();
const mysqlPort = Number(process.env.MYSQL_PORT || process.env.DB_PORT || 3306);
const mysqlDatabase = (process.env.MYSQL_DATABASE || process.env.DB_NAME || '').trim();
const mysqlUser = (process.env.MYSQL_USER || process.env.DB_USER || '').trim();
const mysqlPassword = process.env.MYSQL_PASSWORD ?? process.env.DB_PASSWORD ?? '';
const mysqlSsl = String(process.env.MYSQL_SSL || 'false').toLowerCase() === 'true';

const forceMysql = (process.env.DB_ENGINE || '').trim().toLowerCase() === 'mysql';
const useMysql = Boolean(mysqlHost && mysqlDatabase && mysqlUser) || forceMysql;

let sqliteDb: Database.Database | null = null;
let sqliteDbPath = '';
let mysqlPool: Pool | null = null;

function ensureSqlite(): Database.Database {
  if (!sqliteDb) {
    const configuredDbPath = (process.env.SQLITE_DB_PATH || process.env.DATABASE_PATH || '').trim();
    if (configuredDbPath) {
      sqliteDbPath = path.resolve(configuredDbPath);
    } else {
      const externalDbPath = path.join(getPersistentStorageRoot(), 'database', 'createbio.db');
      const legacyRepoDbPath = path.resolve(process.cwd(), 'createbio.db');
      // Never orphan an existing database, while ensuring fresh installs stay OUTSIDE the Git folder
      if (fs.existsSync(externalDbPath)) {
        sqliteDbPath = externalDbPath;
      } else if (fs.existsSync(legacyRepoDbPath)) {
        sqliteDbPath = legacyRepoDbPath;
      } else {
        sqliteDbPath = externalDbPath;
      }
    }
    fs.mkdirSync(path.dirname(sqliteDbPath), { recursive: true });
    sqliteDb = new Database(sqliteDbPath);
    sqliteDb.pragma('journal_mode = WAL');
    sqliteDb.pragma('foreign_keys = ON');
  }
  return sqliteDb;
}

function ensureMysqlPool(): Pool {
  if (!mysqlPool) {
    if (!mysqlHost || !mysqlDatabase || !mysqlUser) {
      throw new Error(
        'MySQL configuration incomplete: set MYSQL_HOST, MYSQL_DATABASE, MYSQL_USER, and MYSQL_PASSWORD.'
      );
    }
    mysqlPool = mysql.createPool({
      host: mysqlHost,
      port: mysqlPort,
      database: mysqlDatabase,
      user: mysqlUser,
      password: mysqlPassword,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      charset: 'utf8mb4',
      timezone: 'Z',
      ...(mysqlSsl ? { ssl: { rejectUnauthorized: true } } : {}),
    });
  }
  return mysqlPool;
}

export function isMysqlEngine(): boolean {
  return useMysql;
}

export function isDbOutsideGitRepo(): boolean {
  if (useMysql) return true;
  ensureSqlite();
  return isPathOutsideGitRepo(sqliteDbPath);
}

export function getDbLocation(): string {
  if (useMysql) {
    return `mysql://${mysqlUser}@${mysqlHost}:${mysqlPort}/${mysqlDatabase}`;
  }
  ensureSqlite();
  return sqliteDbPath;
}

export function getSqliteInstance(): Database.Database | null {
  return useMysql ? null : ensureSqlite();
}

export function nowSql(): string {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

export function todaySql(): string {
  return new Date().toISOString().slice(0, 10);
}

type SqlBindParam = string | number | boolean | null | Buffer | Date;

function normalizeBindParams(params: unknown[]): SqlBindParam[] {
  return params.map((p) => (p === undefined ? null : (p as SqlBindParam)));
}

export async function dbGet<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T | undefined> {
  const safeParams = normalizeBindParams(params);
  if (useMysql) {
    const pool = ensureMysqlPool();
    const [rows] = await pool.execute<RowDataPacket[]>(sql, safeParams);
    return (rows[0] as T | undefined) ?? undefined;
  }
  const db = ensureSqlite();
  return db.prepare(sql).get(...safeParams) as T | undefined;
}

export async function dbAll<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  const safeParams = normalizeBindParams(params);
  if (useMysql) {
    const pool = ensureMysqlPool();
    const [rows] = await pool.execute<RowDataPacket[]>(sql, safeParams);
    return rows as T[];
  }
  const db = ensureSqlite();
  return db.prepare(sql).all(...safeParams) as T[];
}

export async function dbRun(
  sql: string,
  params: unknown[] = []
): Promise<{ lastInsertId: number; changes: number }> {
  const safeParams = normalizeBindParams(params);
  if (useMysql) {
    const pool = ensureMysqlPool();
    const [res] = await pool.execute<ResultSetHeader>(sql, safeParams);
    return {
      lastInsertId: Number(res.insertId || 0),
      changes: Number(res.affectedRows || 0),
    };
  }
  const db = ensureSqlite();
  const info = db.prepare(sql).run(...safeParams);
  return {
    lastInsertId: Number(info.lastInsertRowid || 0),
    changes: Number(info.changes || 0),
  };
}

export async function upsertSetting(key: string, value: string): Promise<void> {
  const ts = nowSql();
  if (useMysql) {
    await dbRun(
      `INSERT INTO website_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = VALUES(updated_at)`,
      [key, value, ts]
    );
  } else {
    await dbRun(
      `INSERT INTO website_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at`,
      [key, value, ts]
    );
  }
}

async function insertIgnoreSetting(key: string, value: string): Promise<void> {
  if (useMysql) {
    await dbRun(
      `INSERT IGNORE INTO website_settings (setting_key, setting_value) VALUES (?, ?)`,
      [key, value]
    );
  } else {
    await dbRun(
      `INSERT OR IGNORE INTO website_settings (setting_key, setting_value) VALUES (?, ?)`,
      [key, value]
    );
  }
}

async function initMysqlTables(): Promise<void> {
  const pool = ensureMysqlPool();
  const ddlStatements = [
    `CREATE TABLE IF NOT EXISTS users (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(160) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      plan ENUM('free', 'premium') NOT NULL DEFAULT 'free',
      ai_credits_used INT UNSIGNED NOT NULL DEFAULT 0,
      consent_given TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_users_email (email),
      KEY idx_users_plan (plan)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS admin_users (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(160) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(40) NOT NULL DEFAULT 'super_admin',
      totp_secret VARCHAR(128) NULL DEFAULT NULL,
      totp_enabled TINYINT(1) NOT NULL DEFAULT 0,
      totp_backup_codes TEXT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_admin_email (email)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS sessions (
      id VARCHAR(128) NOT NULL,
      subject_id BIGINT UNSIGNED NOT NULL,
      subject_type ENUM('user', 'admin') NOT NULL,
      csrf_token VARCHAR(255) NOT NULL,
      expires_at VARCHAR(40) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_sessions_expires (expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS password_resets (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      email VARCHAR(160) NOT NULL,
      token_hash CHAR(64) NOT NULL,
      expires_at VARCHAR(40) NOT NULL,
      used TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_resets_email_token (email, token_hash)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS templates (
      id VARCHAR(20) NOT NULL,
      slug VARCHAR(80) NOT NULL,
      name VARCHAR(120) NOT NULL,
      category VARCHAR(60) NOT NULL,
      tier ENUM('free', 'premium') NOT NULL DEFAULT 'free',
      layout VARCHAR(50) NOT NULL,
      motif VARCHAR(50) NOT NULL,
      description TEXT NOT NULL,
      primary_color VARCHAR(20) NOT NULL,
      accent_color VARCHAR(20) NOT NULL,
      background_color VARCHAR(20) NOT NULL,
      surface_color VARCHAR(20) NOT NULL,
      text_color VARCHAR(20) NOT NULL,
      muted_color VARCHAR(20) NOT NULL,
      font_heading VARCHAR(30) NOT NULL,
      font_body VARCHAR(30) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_templates_slug (slug),
      KEY idx_templates_tier_active (tier, is_active)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS biodata_profiles (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id BIGINT UNSIGNED NOT NULL,
      title VARCHAR(160) NOT NULL,
      template_slug VARCHAR(80) NOT NULL,
      language ENUM('English', 'Bengali', 'Hindi') NOT NULL DEFAULT 'English',
      data_json LONGTEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_biodata_user_id (user_id),
      KEY idx_biodata_created_at (created_at),
      CONSTRAINT fk_biodata_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS user_files (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id BIGINT UNSIGNED NOT NULL,
      biodata_id BIGINT UNSIGNED NULL,
      file_category VARCHAR(32) NOT NULL DEFAULT 'portrait',
      original_name VARCHAR(255) NOT NULL,
      stored_name VARCHAR(180) NOT NULL,
      mime_type VARCHAR(80) NOT NULL,
      byte_size INT UNSIGNED NOT NULL,
      sha256 CHAR(64) NOT NULL,
      storage_rel_path VARCHAR(255) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_user_files_user (user_id),
      CONSTRAINT fk_user_files_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS user_activity_logs (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id BIGINT UNSIGNED NULL,
      actor_type VARCHAR(20) NOT NULL DEFAULT 'user',
      action VARCHAR(80) NOT NULL,
      details TEXT NOT NULL,
      ip_address VARCHAR(80) NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_activity_user (user_id),
      KEY idx_activity_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS subscriptions (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id BIGINT UNSIGNED NOT NULL,
      plan_code VARCHAR(60) NOT NULL,
      status ENUM('active', 'expired', 'cancelled') NOT NULL DEFAULT 'active',
      starts_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      expires_at VARCHAR(40) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_sub_user_status (user_id, status),
      CONSTRAINT fk_sub_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS payments (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id BIGINT UNSIGNED NOT NULL,
      gateway VARCHAR(30) NOT NULL DEFAULT 'razorpay',
      razorpay_order_id VARCHAR(100) NOT NULL,
      razorpay_payment_id VARCHAR(100) NULL,
      razorpay_signature VARCHAR(160) NULL,
      amount_paise INT UNSIGNED NOT NULL,
      currency VARCHAR(10) NOT NULL DEFAULT 'INR',
      plan_code VARCHAR(60) NOT NULL,
      status ENUM('created', 'captured', 'failed', 'refunded') NOT NULL DEFAULT 'created',
      is_test_mode TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_payments_user_id (user_id),
      CONSTRAINT fk_payments_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS ai_usage (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id BIGINT UNSIGNED NULL,
      guest_key VARCHAR(80) NULL,
      task_type VARCHAR(50) NOT NULL,
      style_tone VARCHAR(40) NOT NULL,
      language VARCHAR(30) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_ai_usage_user_id (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS website_settings (
      setting_key VARCHAR(80) NOT NULL,
      setting_value TEXT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (setting_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS contact_messages (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(160) NOT NULL,
      subject VARCHAR(180) NOT NULL,
      message TEXT NOT NULL,
      status ENUM('new', 'reviewed', 'resolved') NOT NULL DEFAULT 'new',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS faqs (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      question VARCHAR(255) NOT NULL,
      answer TEXT NOT NULL,
      category VARCHAR(60) NOT NULL DEFAULT 'General',
      sort_order INT NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS ad_placements (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      slot_key VARCHAR(60) NOT NULL,
      slot_name VARCHAR(120) NOT NULL,
      ad_client VARCHAR(80) NOT NULL DEFAULT '',
      ad_slot_id VARCHAR(80) NOT NULL DEFAULT '',
      is_enabled TINYINT(1) NOT NULL DEFAULT 0,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_ad_slot_key (slot_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS backup_logs (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      backup_type VARCHAR(30) NOT NULL DEFAULT 'full',
      status ENUM('success', 'failed') NOT NULL,
      archive_name VARCHAR(255) NOT NULL DEFAULT '',
      db_size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
      uploads_size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
      total_size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
      sha256_checksum VARCHAR(64) NOT NULL DEFAULT '',
      encrypted TINYINT(1) NOT NULL DEFAULT 1,
      verified TINYINT(1) NOT NULL DEFAULT 0,
      external_status VARCHAR(60) NOT NULL DEFAULT 'local_only',
      triggered_by VARCHAR(40) NOT NULL DEFAULT 'cron',
      alert_acknowledged TINYINT(1) NOT NULL DEFAULT 0,
      duration_ms INT UNSIGNED NOT NULL DEFAULT 0,
      notes TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_backup_status_created (status, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS deployment_logs (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      app_version VARCHAR(40) NOT NULL DEFAULT '1.0.0',
      git_commit VARCHAR(64) NOT NULL DEFAULT '',
      node_env VARCHAR(30) NOT NULL DEFAULT 'production',
      db_engine VARCHAR(20) NOT NULL DEFAULT 'mysql',
      db_location VARCHAR(255) NOT NULL DEFAULT '',
      users_count INT UNSIGNED NOT NULL DEFAULT 0,
      admins_count INT UNSIGNED NOT NULL DEFAULT 0,
      biodatas_count INT UNSIGNED NOT NULL DEFAULT 0,
      files_count INT UNSIGNED NOT NULL DEFAULT 0,
      integrity_status VARCHAR(20) NOT NULL DEFAULT 'ok',
      notes TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_deploy_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ];

  for (const ddl of ddlStatements) {
    await pool.query(ddl);
  }
}

function initSqliteTables(): void {
  const db = ensureSqlite();
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free', 'premium')),
      ai_credits_used INTEGER NOT NULL DEFAULT 0,
      consent_given INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'super_admin',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      subject_id INTEGER NOT NULL,
      subject_type TEXT NOT NULL CHECK(subject_type IN ('user', 'admin')),
      csrf_token TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS templates (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'free' CHECK(tier IN ('free', 'premium')),
      layout TEXT NOT NULL,
      motif TEXT NOT NULL,
      description TEXT NOT NULL,
      primary_color TEXT NOT NULL,
      accent_color TEXT NOT NULL,
      background_color TEXT NOT NULL,
      surface_color TEXT NOT NULL,
      text_color TEXT NOT NULL,
      muted_color TEXT NOT NULL,
      font_heading TEXT NOT NULL,
      font_body TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS biodata_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      template_slug TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'English',
      data_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_biodata_user_id ON biodata_profiles(user_id);
    CREATE INDEX IF NOT EXISTS idx_biodata_created_at ON biodata_profiles(created_at);

    CREATE TABLE IF NOT EXISTS user_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      biodata_id INTEGER,
      file_category TEXT NOT NULL DEFAULT 'portrait',
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      storage_rel_path TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_user_files_user ON user_files(user_id);

    CREATE TABLE IF NOT EXISTS user_activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      actor_type TEXT NOT NULL DEFAULT 'user',
      action TEXT NOT NULL,
      details TEXT NOT NULL,
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_activity_user ON user_activity_logs(user_id);

    CREATE TABLE IF NOT EXISTS subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      plan_code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'expired', 'cancelled')),
      starts_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      gateway TEXT NOT NULL DEFAULT 'razorpay',
      razorpay_order_id TEXT NOT NULL,
      razorpay_payment_id TEXT,
      razorpay_signature TEXT,
      amount_paise INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      plan_code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'created' CHECK(status IN ('created', 'captured', 'failed', 'refunded')),
      is_test_mode INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id);

    CREATE TABLE IF NOT EXISTS ai_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      guest_key TEXT,
      task_type TEXT NOT NULL,
      style_tone TEXT NOT NULL,
      language TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_ai_usage_user ON ai_usage(user_id);

    CREATE TABLE IF NOT EXISTS website_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new', 'reviewed', 'resolved')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS faqs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ad_placements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slot_key TEXT NOT NULL UNIQUE,
      slot_name TEXT NOT NULL,
      ad_client TEXT NOT NULL DEFAULT '',
      ad_slot_id TEXT NOT NULL DEFAULT '',
      is_enabled INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS backup_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      backup_type TEXT NOT NULL DEFAULT 'full',
      status TEXT NOT NULL CHECK(status IN ('success', 'failed')),
      archive_name TEXT NOT NULL DEFAULT '',
      db_size_bytes INTEGER NOT NULL DEFAULT 0,
      uploads_size_bytes INTEGER NOT NULL DEFAULT 0,
      total_size_bytes INTEGER NOT NULL DEFAULT 0,
      sha256_checksum TEXT NOT NULL DEFAULT '',
      encrypted INTEGER NOT NULL DEFAULT 1,
      verified INTEGER NOT NULL DEFAULT 0,
      external_status TEXT NOT NULL DEFAULT 'local_only',
      triggered_by TEXT NOT NULL DEFAULT 'cron',
      alert_acknowledged INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_backup_status_created ON backup_logs(status, created_at);

    CREATE TABLE IF NOT EXISTS deployment_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      app_version TEXT NOT NULL DEFAULT '1.0.0',
      git_commit TEXT NOT NULL DEFAULT '',
      node_env TEXT NOT NULL DEFAULT 'production',
      db_engine TEXT NOT NULL DEFAULT 'sqlite',
      db_location TEXT NOT NULL DEFAULT '',
      users_count INTEGER NOT NULL DEFAULT 0,
      admins_count INTEGER NOT NULL DEFAULT 0,
      biodatas_count INTEGER NOT NULL DEFAULT 0,
      files_count INTEGER NOT NULL DEFAULT 0,
      integrity_status TEXT NOT NULL DEFAULT 'ok',
      notes TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_deploy_created ON deployment_logs(created_at);
  `);
}

async function ensureAdminTwoFactorColumns(): Promise<void> {
  if (useMysql) {
    const existingRows = await dbAll<{ COLUMN_NAME: string }>(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'admin_users'`,
      [mysqlDatabase]
    );
    const cols = new Set(existingRows.map((r) => r.COLUMN_NAME.toLowerCase()));
    if (!cols.has('totp_secret')) {
      await dbRun('ALTER TABLE admin_users ADD COLUMN totp_secret VARCHAR(128) NULL DEFAULT NULL AFTER role');
    }
    if (!cols.has('totp_enabled')) {
      await dbRun('ALTER TABLE admin_users ADD COLUMN totp_enabled TINYINT(1) NOT NULL DEFAULT 0 AFTER totp_secret');
    }
    if (!cols.has('totp_backup_codes')) {
      await dbRun('ALTER TABLE admin_users ADD COLUMN totp_backup_codes TEXT NULL AFTER totp_enabled');
    }
  } else {
    const db = ensureSqlite();
    const info = db.pragma('table_info(admin_users)') as Array<{ name: string }>;
    const cols = new Set(info.map((c) => c.name.toLowerCase()));
    if (!cols.has('totp_secret')) {
      db.exec('ALTER TABLE admin_users ADD COLUMN totp_secret TEXT');
    }
    if (!cols.has('totp_enabled')) {
      db.exec('ALTER TABLE admin_users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0');
    }
    if (!cols.has('totp_backup_codes')) {
      db.exec('ALTER TABLE admin_users ADD COLUMN totp_backup_codes TEXT');
    }
  }
}

export async function initDatabase(): Promise<void> {
  if (useMysql) {
    await initMysqlTables();
  } else {
    initSqliteTables();
  }
  await ensureAdminTwoFactorColumns();

  // Non-destructive seeding (only when empty)
  const tplCount = await dbGet<{ c: number }>('SELECT COUNT(*) as c FROM templates');
  if (!tplCount || tplCount.c === 0) {
    for (const item of BIODATA_TEMPLATES) {
      await dbRun(
        `INSERT INTO templates (
          id, slug, name, category, tier, layout, motif, description,
          primary_color, accent_color, background_color, surface_color,
          text_color, muted_color, font_heading, font_body, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id,
          item.slug,
          item.name,
          item.category,
          item.tier,
          item.layout,
          item.motif,
          item.description,
          item.primaryColor,
          item.accentColor,
          item.backgroundColor,
          item.surfaceColor,
          item.textColor,
          item.mutedColor,
          item.fontHeading,
          item.fontBody,
          item.isActive ? 1 : 0,
        ]
      );
    }
  }

  const defaultSettings: Record<string, string> = {
    site_name: 'CreateBio',
    site_domain: 'https://createbio.store',
    tagline: 'Your Story. Your Biodata. Beautifully Created.',
    hero_headline: 'Your Story. Your Biodata. Beautifully Created.',
    hero_subheadline:
      'Compose culturally respectful, print-ready A4 personal, career, and family biodatas in English, Bengali, or Hindi with curated templates and an AI writing assistant.',
    currency: 'INR',
    currency_symbol: '₹',
    free_price: '0',
    premium_monthly_price: '299',
    premium_lifetime_price: '799',
    free_ai_limit: '5',
    premium_ai_limit: '100',
    free_max_biodatas: '2',
    premium_max_biodatas: '25',
    adsense_global_enabled: '0',
    adsense_publisher_id: '',
    ga_enabled: '1',
    ga_measurement_id: process.env.GA_MEASUREMENT_ID || 'G-QZXZEYDCM3',
    gsc_verification_code:
      process.env.GSC_VERIFICATION_CODE || 'EJFxlagt7XP9E0DbvBeJtDR5T-KKZmH9sT3pdAImmoQ',
    gsc_html_file_token: process.env.GSC_HTML_FILE_TOKEN || '',
    razorpay_mode: 'test',
    support_email: 'support@createbio.store',
    whatsapp_enabled: '1',
    whatsapp_number: (process.env.SUPPORT_WHATSAPP_NUMBER || '').replace(/\D/g, ''),
    whatsapp_message: 'Hi CreateBio Support, I need help with my biodata.',
  };

  for (const [k, v] of Object.entries(defaultSettings)) {
    await insertIgnoreSetting(k, v);
  }

  const existingGaRow = await dbGet<{ setting_value: string }>(
    "SELECT setting_value FROM website_settings WHERE setting_key = 'ga_measurement_id'"
  );
  if (existingGaRow && existingGaRow.setting_value.trim() === '') {
    await upsertSetting('ga_measurement_id', defaultSettings.ga_measurement_id);
    await upsertSetting('ga_enabled', '1');
  }

  const existingGscRow = await dbGet<{ setting_value: string }>(
    "SELECT setting_value FROM website_settings WHERE setting_key = 'gsc_verification_code'"
  );
  if (existingGscRow && existingGscRow.setting_value.trim() === '') {
    await upsertSetting('gsc_verification_code', defaultSettings.gsc_verification_code);
  }

  const faqCount = await dbGet<{ c: number }>('SELECT COUNT(*) as c FROM faqs');
  if (!faqCount || faqCount.c === 0) {
    const seedFaqs: Array<[string, string, string, number]> = [
      [
        'Do I need an account to explore templates or try the biodata builder?',
        'No. You can explore all 20 templates, build your biodata in the live editor, and preview your A4 layout without signing up. Creating a free account lets you save profiles to your private dashboard and return anytime.',
        'Getting Started',
        1,
      ],
      [
        'Does the AI Biodata Writer invent or exaggerate personal details?',
        'Never. Our server-side Gemini AI assistant strictly uses only the facts you enter in the form. It polishes grammar, tone, and phrasing—and always shows you a draft you can edit or regenerate before applying.',
        'AI Assistant',
        2,
      ],
      [
        'Are Bengali and Hindi scripts supported in the A4 PDF download?',
        'Yes. CreateBio loads dedicated Noto Sans Bengali and Noto Sans Devanagari fonts so Bengali and Hindi biodatas render cleanly without broken ligatures in both live preview and PDF export.',
        'Languages & PDF',
        3,
      ],
      [
        'Is my family and contact information kept private?',
        'Yes. Your biodatas are private to your authenticated account, never exposed on public URLs, and only sent to the AI assistant when you explicitly opt in. You can delete any profile or your entire account permanently at any time.',
        'Privacy & Security',
        4,
      ],
      [
        'How does Razorpay billing work for Premium plans?',
        'Payments are verified server-side using Razorpay HMAC-SHA256 signature validation. While merchant credentials are being finalized, checkout operates in Test Mode so no real funds are charged.',
        'Billing & Plans',
        5,
      ],
      [
        'Can I deploy CreateBio on Hostinger shared hosting?',
        'Yes. The repository includes a complete Hostinger deployment package with the PHP 8.2+ REST API, MySQL schema, Apache .htaccess rules, automated encrypted backups, and step-by-step setup documentation.',
        'Hosting',
        6,
      ],
    ];
    for (const [q, a, c, o] of seedFaqs) {
      await dbRun(
        'INSERT INTO faqs (question, answer, category, sort_order) VALUES (?, ?, ?, ?)',
        [q, a, c, o]
      );
    }
  }

  const adCount = await dbGet<{ c: number }>('SELECT COUNT(*) as c FROM ad_placements');
  if (!adCount || adCount.c === 0) {
    await dbRun(
      'INSERT INTO ad_placements (slot_key, slot_name, ad_client, ad_slot_id, is_enabled) VALUES (?, ?, ?, ?, ?)',
      ['templates_banner', 'Template Gallery Bottom Banner', '', '', 0]
    );
    await dbRun(
      'INSERT INTO ad_placements (slot_key, slot_name, ad_client, ad_slot_id, is_enabled) VALUES (?, ?, ?, ?, ?)',
      ['faq_sidebar', 'FAQ Page Footer Banner', '', '', 0]
    );
    await dbRun(
      'INSERT INTO ad_placements (slot_key, slot_name, ad_client, ad_slot_id, is_enabled) VALUES (?, ?, ?, ?, ?)',
      ['builder_below', 'Builder Below Workspace Banner', '', '', 0]
    );
  }
}

export async function getSettingsMap(): Promise<Record<string, string>> {
  const rows = await dbAll<{ setting_key: string; setting_value: string }>(
    'SELECT setting_key, setting_value FROM website_settings'
  );
  const map: Record<string, string> = {};
  for (const row of rows) {
    map[row.setting_key] = row.setting_value;
  }
  return map;
}

export async function logUserActivity(
  userId: number | null,
  actorType: 'user' | 'admin' | 'system',
  action: string,
  details: string,
  ipAddress = ''
): Promise<void> {
  try {
    await dbRun(
      'INSERT INTO user_activity_logs (user_id, actor_type, action, details, ip_address) VALUES (?, ?, ?, ?, ?)',
      [userId, actorType, action.slice(0, 80), details.slice(0, 1000), ipAddress.slice(0, 80)]
    );
  } catch {
    // Non-blocking audit log
  }
}

export const ALL_DATA_TABLES = [
  'users',
  'admin_users',
  'sessions',
  'password_resets',
  'templates',
  'biodata_profiles',
  'user_files',
  'user_activity_logs',
  'subscriptions',
  'payments',
  'ai_usage',
  'website_settings',
  'contact_messages',
  'faqs',
  'ad_placements',
  'backup_logs',
  'deployment_logs',
] as const;

export interface IntegrityCheckItem {
  name: string;
  ok: boolean;
  detail: string;
}

export interface DataIntegrityReport {
  status: 'ok' | 'warning' | 'failed';
  dbConnected: boolean;
  dbEngine: 'mysql' | 'sqlite';
  dbPersistent: boolean;
  dbOutsideGit: boolean;
  counts: {
    users: number;
    admins: number;
    biodatas: number;
    files: number;
  };
  checks: IntegrityCheckItem[];
  checkedAt: string;
}

export interface DeploymentLogRow {
  id: number;
  app_version: string;
  git_commit: string;
  node_env: string;
  db_engine: string;
  db_location: string;
  users_count: number;
  admins_count: number;
  biodatas_count: number;
  files_count: number;
  integrity_status: string;
  notes: string;
  created_at: string;
}

export async function runDataIntegrityCheck(): Promise<DataIntegrityReport> {
  const checks: IntegrityCheckItem[] = [];
  let dbConnected = false;
  const counts = { users: 0, admins: 0, biodatas: 0, files: 0 };

  try {
    await dbGet('SELECT 1 as ok');
    dbConnected = true;
    checks.push({
      name: 'Database Connectivity',
      ok: true,
      detail: useMysql ? 'Connected to Hostinger MySQL/MariaDB' : 'Connected to SQLite storage',
    });
  } catch (err) {
    checks.push({
      name: 'Database Connectivity',
      ok: false,
      detail: err instanceof Error ? err.message : 'Unable to reach database',
    });
  }

  const outsideGit = isDbOutsideGitRepo();
  const dbPersistent = useMysql || outsideGit;
  checks.push({
    name: 'Deployment Isolation (Outside Git Repo)',
    ok: dbPersistent,
    detail: useMysql
      ? 'Primary Hostinger MySQL is completely independent of GitHub deployments'
      : outsideGit
      ? 'SQLite file is isolated outside the Git deployment folder'
      : 'WARNING: Local SQLite file sits inside the Git deployment folder and can be overwritten on redeploy unless MYSQL_* or external SQLITE_DB_PATH is configured',
  });

  if (dbConnected) {
    try {
      const [u, a, b, f] = await Promise.all([
        dbGet<{ c: number }>('SELECT COUNT(*) as c FROM users'),
        dbGet<{ c: number }>('SELECT COUNT(*) as c FROM admin_users'),
        dbGet<{ c: number }>('SELECT COUNT(*) as c FROM biodata_profiles'),
        dbGet<{ c: number }>('SELECT COUNT(*) as c FROM user_files'),
      ]);
      counts.users = Number(u?.c || 0);
      counts.admins = Number(a?.c || 0);
      counts.biodatas = Number(b?.c || 0);
      counts.files = Number(f?.c || 0);
      checks.push({
        name: 'Core Tables & Row Counts',
        ok: true,
        detail: `${counts.users} users, ${counts.admins} admins, ${counts.biodatas} biodatas, ${counts.files} uploaded files`,
      });
    } catch (err) {
      checks.push({
        name: 'Core Tables & Row Counts',
        ok: false,
        detail: err instanceof Error ? err.message : 'Missing core tables',
      });
    }

    if (!useMysql) {
      try {
        const db = ensureSqlite();
        const integrity = db.pragma('integrity_check', { simple: true });
        const fkIssues = db.pragma('foreign_key_check') as unknown[];
        checks.push({
          name: 'SQLite B-Tree & Foreign Key Integrity',
          ok: integrity === 'ok' && fkIssues.length === 0,
          detail:
            integrity === 'ok' && fkIssues.length === 0
              ? 'SQLite integrity_check=ok, 0 foreign key violations'
              : `integrity=${String(integrity)}, fk_violations=${fkIssues.length}`,
        });
      } catch (err) {
        checks.push({
          name: 'SQLite B-Tree & Foreign Key Integrity',
          ok: false,
          detail: err instanceof Error ? err.message : 'SQLite pragma check failed',
        });
      }
    } else {
      try {
        const orphanBio = await dbGet<{ c: number }>(
          'SELECT COUNT(*) as c FROM biodata_profiles bp LEFT JOIN users u ON u.id = bp.user_id WHERE u.id IS NULL'
        );
        const orphanFiles = await dbGet<{ c: number }>(
          'SELECT COUNT(*) as c FROM user_files uf LEFT JOIN users u ON u.id = uf.user_id WHERE u.id IS NULL'
        );
        const orphanTotal = Number(orphanBio?.c || 0) + Number(orphanFiles?.c || 0);
        checks.push({
          name: 'Relational Referential Integrity',
          ok: orphanTotal === 0,
          detail:
            orphanTotal === 0
              ? 'Zero orphaned biodata or file records detected'
              : `Detected ${orphanTotal} orphaned child record(s)`,
        });
      } catch (err) {
        checks.push({
          name: 'Relational Referential Integrity',
          ok: false,
          detail: err instanceof Error ? err.message : 'Referential check failed',
        });
      }
    }
  }

  const hasFatal = !dbConnected || checks.some((c) => !c.ok && c.name !== 'Deployment Isolation (Outside Git Repo)');
  const status: 'ok' | 'warning' | 'failed' = hasFatal
    ? 'failed'
    : !dbPersistent || checks.some((c) => !c.ok)
    ? 'warning'
    : 'ok';

  return {
    status,
    dbConnected,
    dbEngine: useMysql ? 'mysql' : 'sqlite',
    dbPersistent,
    dbOutsideGit: outsideGit,
    counts,
    checks,
    checkedAt: new Date().toISOString(),
  };
}

export async function recordDeploymentEvent(): Promise<void> {
  try {
    const report = await runDataIntegrityCheck();
    const gitCommit = (
      process.env.GITHUB_SHA ||
      process.env.GIT_COMMIT ||
      process.env.COMMIT_SHA ||
      ''
    )
      .trim()
      .slice(0, 64);
    const appVersion = (process.env.npm_package_version || '1.0.0').slice(0, 40);
    const nodeEnv = (process.env.NODE_ENV || 'development').slice(0, 30);
    const safeLoc = useMysql ? getDbLocation().replace(/:[^@]*@/, ':***@') : path.basename(getDbLocation());

    if (!useMysql) {
      console.warn(
        `[CreateBio Storage Notice] Active database engine is SQLite (${getDbLocation()}). ` +
          `For permanent Hostinger production storage across GitHub syncs, configure MYSQL_HOST, MYSQL_DATABASE, MYSQL_USER, and MYSQL_PASSWORD in Hostinger hPanel or ${getPersistentStorageRoot()}/.env.`
      );
    }

    // Deduplicate rapid dev restarts within 120 seconds when commit & engine haven't changed
    const latest = await dbGet<DeploymentLogRow>(
      'SELECT * FROM deployment_logs ORDER BY id DESC LIMIT 1'
    );
    if (latest) {
      const ageMs = Date.now() - new Date(latest.created_at).getTime();
      if (
        Number.isFinite(ageMs) &&
        ageMs < 120_000 &&
        latest.git_commit === gitCommit &&
        latest.db_engine === report.dbEngine
      ) {
        return;
      }
    }

    const notes = report.dbPersistent
      ? 'Non-destructive startup complete; existing records and uploads preserved.'
      : 'Started in local SQLite fallback inside repository; configure Hostinger MySQL for permanent persistence.';

    await dbRun(
      `INSERT INTO deployment_logs (
        app_version, git_commit, node_env, db_engine, db_location,
        users_count, admins_count, biodatas_count, files_count, integrity_status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        appVersion,
        gitCommit,
        nodeEnv,
        report.dbEngine,
        safeLoc.slice(0, 255),
        report.counts.users,
        report.counts.admins,
        report.counts.biodatas,
        report.counts.files,
        report.status,
        notes,
      ]
    );
  } catch {
    // Non-blocking audit record
  }
}

export async function getAllTableSnapshots(): Promise<Record<string, unknown[]>> {
  const snapshot: Record<string, unknown[]> = {};
  for (const table of ALL_DATA_TABLES) {
    snapshot[table] = await dbAll(`SELECT * FROM ${table}`);
  }
  return snapshot;
}

export async function getDatabaseRuntimeInfo(): Promise<{
  engine: 'mysql' | 'sqlite';
  location: string;
  tables: Record<string, number>;
  dbSizeBytes: number;
}> {
  const tables: Record<string, number> = {};
  for (const table of ALL_DATA_TABLES) {
    const row = await dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM ${table}`);
    tables[table] = Number(row?.c || 0);
  }

  let dbSizeBytes = 0;
  if (useMysql) {
    const sizeRow = await dbGet<{ sz: number }>(
      `SELECT COALESCE(SUM(data_length + index_length), 0) as sz
       FROM information_schema.TABLES WHERE table_schema = ?`,
      [mysqlDatabase]
    );
    dbSizeBytes = Number(sizeRow?.sz || 0);
  } else {
    ensureSqlite();
    for (const suffix of ['', '-wal', '-shm']) {
      const p = `${sqliteDbPath}${suffix}`;
      if (fs.existsSync(p)) {
        dbSizeBytes += fs.statSync(p).size;
      }
    }
  }

  return {
    engine: useMysql ? 'mysql' : 'sqlite',
    location: getDbLocation(),
    tables,
    dbSizeBytes,
  };
}
