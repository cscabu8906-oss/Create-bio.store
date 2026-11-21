#!/usr/bin/env node
import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import Database from 'better-sqlite3';
import mysql from 'mysql2/promise';

const MAGIC_HEADER = Buffer.from('CBENC1\0\0', 'ascii');
const TABLES = [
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

function getUploadsDir() {
  const configured = (process.env.UPLOADS_DIR || '').trim();
  const dir = configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), '..', 'createbio-storage', 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getBackupsDir() {
  const configured = (process.env.BACKUP_DIR || '').trim();
  const dir = configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), '..', 'createbio-storage', 'backups');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getBackupSecret(backupDir) {
  const envKey = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  if (envKey.length >= 16) return envKey;
  const keyFile = path.join(backupDir, '.backup.key');
  if (fs.existsSync(keyFile)) {
    const existing = fs.readFileSync(keyFile, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(keyFile, generated, { mode: 0o600 });
  return generated;
}

function deriveAesKey(secret) {
  return crypto.scryptSync(secret, 'createbio-backup-aes256-salt-v1', 32);
}

function encryptAes256Gcm(plainBuffer, secret) {
  const key = deriveAesKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([MAGIC_HEADER, iv, authTag, encrypted]);
}

function decryptAes256Gcm(encBuffer, secret) {
  const iv = encBuffer.subarray(8, 20);
  const authTag = encBuffer.subarray(20, 36);
  const ciphertext = encBuffer.subarray(36);
  const key = deriveAesKey(secret);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function createTarBuffer(entries) {
  const blocks = [];
  const nowOctal = Math.floor(Date.now() / 1000).toString(8).padStart(11, '0');
  for (const entry of entries) {
    const header = Buffer.alloc(512, 0);
    header.write(entry.name.replace(/^\/+/, '').slice(0, 99), 0, 100, 'utf8');
    header.write('0000640\0', 100, 8, 'ascii');
    header.write('0000000\0', 108, 8, 'ascii');
    header.write('0000000\0', 116, 8, 'ascii');
    header.write(entry.content.length.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii');
    header.write(nowOctal + '\0', 136, 12, 'ascii');
    header.fill(0x20, 148, 156);
    header.write('0', 156, 1, 'ascii');
    header.write('ustar\0', 257, 6, 'ascii');
    header.write('00', 263, 2, 'ascii');
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += header[i];
    header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
    blocks.push(header, entry.content);
    const rem = entry.content.length % 512;
    if (rem > 0) blocks.push(Buffer.alloc(512 - rem, 0));
  }
  blocks.push(Buffer.alloc(1024, 0));
  return Buffer.concat(blocks);
}

async function main() {
  const startMs = Date.now();
  const backupDir = getBackupsDir();
  const uploadsDir = getUploadsDir();
  const retentionDays = Math.max(1, Number(process.env.BACKUP_RETENTION_DAYS || 30));
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const archiveName = `createbio-backup-full-${ts}.tar.gz.enc`;
  const archivePath = path.join(backupDir, archiveName);

  const useMysql = Boolean(
    (process.env.MYSQL_HOST || '').trim() &&
      (process.env.MYSQL_DATABASE || '').trim() &&
      (process.env.MYSQL_USER || '').trim()
  );

  let pool = null;
  let sqlite = null;

  try {
    const entries = [];
    const snapshot = {};
    let dbSizeBytes = 0;
    let uploadsSizeBytes = 0;

    if (useMysql) {
      pool = await mysql.createPool({
        host: process.env.MYSQL_HOST,
        port: Number(process.env.MYSQL_PORT || 3306),
        user: process.env.MYSQL_USER,
        password: process.env.MYSQL_PASSWORD || '',
        database: process.env.MYSQL_DATABASE,
        charset: 'utf8mb4',
      });
      for (const tbl of TABLES) {
        try {
          const [rows] = await pool.query(`SELECT * FROM \`${tbl}\``);
          snapshot[tbl] = rows;
        } catch {
          snapshot[tbl] = [];
        }
      }
    } else {
      const dbPath = (process.env.SQLITE_DB_PATH || '').trim()
        ? path.resolve(process.env.SQLITE_DB_PATH)
        : path.resolve(process.cwd(), 'createbio.db');
      sqlite = new Database(dbPath);
      for (const tbl of TABLES) {
        try {
          snapshot[tbl] = sqlite.prepare(`SELECT * FROM \`${tbl}\``).all();
        } catch {
          snapshot[tbl] = [];
        }
      }
      const tmpDb = path.join(backupDir, `.tmp-cli-${ts}.db`);
      await sqlite.backup(tmpDb);
      const rawDb = fs.readFileSync(tmpDb);
      fs.unlinkSync(tmpDb);
      entries.push({ name: 'database/createbio.db', content: rawDb });
      dbSizeBytes += rawDb.length;
    }

    const jsonBuf = Buffer.from(JSON.stringify({ exportedAt: new Date().toISOString(), tables: snapshot }, null, 2), 'utf8');
    entries.push({ name: 'database/snapshot.json', content: jsonBuf });
    dbSizeBytes += jsonBuf.length;

    const walk = (dir) => {
      if (!fs.existsSync(dir)) return;
      for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, item.name);
        if (item.isDirectory()) walk(full);
        else if (item.isFile()) {
          const rel = path.relative(uploadsDir, full).replace(/\\/g, '/');
          const buf = fs.readFileSync(full);
          uploadsSizeBytes += buf.length;
          entries.push({ name: `uploads/${rel}`, content: buf });
        }
      }
    };
    walk(uploadsDir);

    const manifestBuf = Buffer.from(
      JSON.stringify({ app: 'createbio.store', triggeredBy: 'cli_cron', createdAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
    entries.push({ name: 'config/manifest.json', content: manifestBuf });

    const gzipBuf = zlib.gzipSync(createTarBuffer(entries), { level: 6 });
    const secret = getBackupSecret(backupDir);
    const encBuf = encryptAes256Gcm(gzipBuf, secret);
    fs.writeFileSync(archivePath, encBuf, { mode: 0o600 });

    const rawCheck = fs.readFileSync(archivePath);
    const sha256 = crypto.createHash('sha256').update(rawCheck).digest('hex');
    zlib.gunzipSync(decryptAes256Gcm(rawCheck, secret));
    fs.writeFileSync(`${archivePath}.sha256`, `${sha256}  ${archiveName}\n`, { mode: 0o600 });

    // Retention cleanup
    const cutoff = Date.now() - retentionDays * 86400 * 1000;
    for (const f of fs.readdirSync(backupDir)) {
      if (!f.startsWith('createbio-backup-') || f === archiveName || f === `${archiveName}.sha256`) continue;
      const p = path.join(backupDir, f);
      if (fs.statSync(p).mtimeMs < cutoff) fs.unlinkSync(p);
    }

    const durationMs = Date.now() - startMs;
    const insertSql = `INSERT INTO backup_logs (backup_type, status, archive_name, db_size_bytes, uploads_size_bytes, total_size_bytes, sha256_checksum, encrypted, verified, external_status, triggered_by, alert_acknowledged, duration_ms, notes) VALUES ('full', 'success', ?, ?, ?, ?, ?, 1, 1, 'local_only', 'cron', 0, ?, 'Hostinger CLI cron backup verified SHA-256')`;
    const params = [archiveName, dbSizeBytes, uploadsSizeBytes, rawCheck.length, sha256, durationMs];
    if (pool) await pool.execute(insertSql, params);
    else if (sqlite) sqlite.prepare(insertSql).run(...params);

    fs.appendFileSync(path.join(backupDir, 'backup.log'), `[${new Date().toISOString()}] SUCCESS cli_cron file=${archiveName} size=${rawCheck.length} sha256=${sha256}\n`);
    console.log(JSON.stringify({ ok: true, archiveName, sizeBytes: rawCheck.length, sha256 }, null, 2));
  } finally {
    if (sqlite) sqlite.close();
    if (pool) await pool.end();
  }
}

main().catch((err) => {
  console.error('CLI Backup failed:', err);
  process.exit(1);
});
