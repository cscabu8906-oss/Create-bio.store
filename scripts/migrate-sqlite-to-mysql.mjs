#!/usr/bin/env node
import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import mysql from 'mysql2/promise';

const args = new Set(process.argv.slice(2));
const confirmMigrate = args.has('--confirm-migrate');

const ORDERED_TABLES = [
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
];

function resolveSqlitePath() {
  const configured = (process.env.SQLITE_DB_PATH || '').trim();
  return configured ? path.resolve(configured) : path.resolve(process.cwd(), 'createbio.db');
}

function getBackupDir() {
  const configured = (process.env.BACKUP_DIR || '').trim();
  const dir = configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), '..', 'createbio-storage', 'backups');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function main() {
  const sqlitePath = resolveSqlitePath();
  if (!fs.existsSync(sqlitePath)) {
    console.error(`Source SQLite database not found at: ${sqlitePath}`);
    process.exit(1);
  }

  const host = (process.env.MYSQL_HOST || '').trim();
  const database = (process.env.MYSQL_DATABASE || '').trim();
  const user = (process.env.MYSQL_USER || '').trim();
  const password = process.env.MYSQL_PASSWORD || '';
  const port = Number(process.env.MYSQL_PORT || 3306);

  if (!host || !database || !user) {
    console.error('Missing MYSQL_HOST, MYSQL_DATABASE, or MYSQL_USER environment variables.');
    process.exit(1);
  }

  const sqlite = new Database(sqlitePath, { readonly: true });
  const integrity = sqlite.pragma('integrity_check', { simple: true });
  if (integrity !== 'ok') {
    console.error(`Source SQLite integrity check failed: ${integrity}`);
    process.exit(1);
  }

  const pool = await mysql.createPool({
    host,
    port,
    user,
    password,
    database,
    charset: 'utf8mb4',
    ssl: process.env.MYSQL_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  });

  try {
    console.log('\n=== CreateBio Safe SQLite -> Hostinger MySQL Migration ===');
    console.log(`Mode: ${confirmMigrate ? 'EXECUTE NON-DESTRUCTIVE MIGRATION' : 'DRY-RUN INSPECTION (Zero Writes)'}`);
    console.log(`Source SQLite: ${sqlitePath} (integrity: ${integrity})`);
    console.log(`Target MySQL: ${user}@${host}:${port}/${database}\n`);

    const summary = [];
    for (const table of ORDERED_TABLES) {
      let srcCount = 0;
      try {
        srcCount = sqlite.prepare(`SELECT COUNT(*) AS c FROM \`${table}\``).get().c || 0;
      } catch {
        srcCount = 0;
      }

      let dstCount = -1;
      try {
        const [rows] = await pool.query(`SELECT COUNT(*) AS c FROM \`${table}\``);
        dstCount = Number(rows[0]?.c || 0);
      } catch {
        dstCount = -1;
      }

      summary.push({ table, sqliteRows: srcCount, mysqlRows: dstCount === -1 ? 'TABLE_MISSING' : dstCount });
    }

    console.table(summary);

    if (!confirmMigrate) {
      console.log('Dry-run complete. Existing records in both SQLite and MySQL are untouched.');
      console.log('To perform additive migration (INSERT IGNORE, zero drops/truncates), run:');
      console.log('  node scripts/migrate-sqlite-to-mysql.mjs --confirm-migrate\n');
      return;
    }

    // 1. Pre-migration verified safety backup outside workspace
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const preDir = path.join(getBackupDir(), 'pre-mysql-migration');
    fs.mkdirSync(preDir, { recursive: true });
    const copyPath = path.join(preDir, `createbio-pre-mysql-${ts}.db`);
    await sqlite.backup(copyPath);
    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(copyPath)).digest('hex');
    fs.writeFileSync(`${copyPath}.sha256`, `${sha256}  ${path.basename(copyPath)}\n`, { mode: 0o600 });
    console.log(`Pre-migration verified SQLite backup created: ${copyPath} (SHA-256: ${sha256})`);

    // 2. Non-destructive copy into MySQL using INSERT IGNORE
    const conn = await pool.getConnection();
    try {
      await conn.query('SET FOREIGN_KEY_CHECKS = 0');
      for (const table of ORDERED_TABLES) {
        let rows = [];
        try {
          rows = sqlite.prepare(`SELECT * FROM \`${table}\``).all();
        } catch {
          continue;
        }
        if (rows.length === 0) continue;

        let migrated = 0;
        for (const row of rows) {
          const cols = Object.keys(row);
          const colSql = cols.map((c) => `\`${c}\``).join(', ');
          const phSql = cols.map(() => '?').join(', ');
          const vals = cols.map((c) => row[c]);
          const [res] = await conn.execute(
            `INSERT IGNORE INTO \`${table}\` (${colSql}) VALUES (${phSql})`,
            vals
          );
          if (res.affectedRows > 0) migrated += 1;
        }
        console.log(`Migrated ${migrated}/${rows.length} new rows into \`${table}\` (existing rows preserved).`);
      }
      await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    } finally {
      conn.release();
    }

    console.log('\nMigration complete. Zero existing rows were dropped, truncated, or overwritten.\n');
  } finally {
    sqlite.close();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Migration error:', err);
  process.exit(1);
});
