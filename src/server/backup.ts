import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import {
  ALL_DATA_TABLES,
  type DeploymentLogRow,
  dbAll,
  dbGet,
  dbRun,
  getAllTableSnapshots,
  getDatabaseRuntimeInfo,
  getDbLocation,
  getSqliteInstance,
  isMysqlEngine,
  logUserActivity,
  runDataIntegrityCheck,
} from './db';
import { getPersistentStorageRoot, isPathOutsideGitRepo } from './env';
import { getUploadsBaseDir, getUploadsDiskStats } from './storage';

const MAGIC_HEADER = Buffer.from('CBENC1\0\0', 'ascii'); // 8 bytes

export interface BackupLogRow {
  id: number;
  backup_type: string;
  status: 'success' | 'failed';
  archive_name: string;
  db_size_bytes: number;
  uploads_size_bytes: number;
  total_size_bytes: number;
  sha256_checksum: string;
  encrypted: number;
  verified: number;
  external_status: string;
  triggered_by: string;
  alert_acknowledged: number;
  duration_ms: number;
  notes: string;
  created_at: string;
}

export function getBackupsBaseDir(): string {
  const configured = (process.env.BACKUP_DIR || '').trim();
  const baseDir = configured
    ? path.resolve(configured)
    : path.join(getPersistentStorageRoot(), 'backups');
  fs.mkdirSync(baseDir, { recursive: true });
  return baseDir;
}

export function isBackupsOutsideGitRepo(): boolean {
  return isPathOutsideGitRepo(getBackupsBaseDir());
}

export function getBackupRetentionDays(): number {
  const raw = Number(process.env.BACKUP_RETENTION_DAYS || 30);
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 30;
}

export function getBackupCronHourUtc(): number {
  const raw = Number(process.env.BACKUP_CRON_HOUR_UTC ?? 2);
  if (!Number.isFinite(raw) || raw < 0 || raw > 23) return 2;
  return Math.floor(raw);
}

function getBackupSecret(): { secret: string; source: 'env' | 'keyfile' } {
  const envKey = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  if (envKey.length >= 16) {
    return { secret: envKey, source: 'env' };
  }
  const keyFile = path.join(getBackupsBaseDir(), '.backup.key');
  if (fs.existsSync(keyFile)) {
    const existing = fs.readFileSync(keyFile, 'utf8').trim();
    if (existing.length >= 32) {
      return { secret: existing, source: 'keyfile' };
    }
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(keyFile, generated, { mode: 0o600 });
  return { secret: generated, source: 'keyfile' };
}

function deriveAesKey(secret: string): Buffer {
  return crypto.scryptSync(secret, 'createbio-backup-aes256-salt-v1', 32);
}

function appendBackupTextLog(line: string): void {
  try {
    const logPath = path.join(getBackupsBaseDir(), 'backup.log');
    fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${line}\n`, { encoding: 'utf8' });
  } catch {
    // ignore disk log errors
  }
}

// Pure POSIX USTAR tar builder (no external binary dependency)
function createTarBuffer(entries: Array<{ name: string; content: Buffer }>): Buffer {
  const blocks: Buffer[] = [];
  const nowOctal = Math.floor(Date.now() / 1000)
    .toString(8)
    .padStart(11, '0');

  for (const entry of entries) {
    const cleanName = entry.name.replace(/^\/+/, '').slice(0, 99);
    const header = Buffer.alloc(512, 0);
    header.write(cleanName, 0, 100, 'utf8');
    header.write('0000640\0', 100, 8, 'ascii');
    header.write('0000000\0', 108, 8, 'ascii');
    header.write('0000000\0', 116, 8, 'ascii');
    header.write(entry.content.length.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii');
    header.write(nowOctal + '\0', 136, 12, 'ascii');
    header.fill(0x20, 148, 156); // checksum placeholder
    header.write('0', 156, 1, 'ascii');
    header.write('ustar\0', 257, 6, 'ascii');
    header.write('00', 263, 2, 'ascii');

    let checksum = 0;
    for (let i = 0; i < 512; i++) {
      checksum += header[i];
    }
    header.write(checksum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
    blocks.push(header);

    blocks.push(entry.content);
    const rem = entry.content.length % 512;
    if (rem > 0) {
      blocks.push(Buffer.alloc(512 - rem, 0));
    }
  }

  blocks.push(Buffer.alloc(1024, 0));
  return Buffer.concat(blocks);
}

function escapeSqlVal(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  if (typeof val === 'boolean') return val ? '1' : '0';
  const str = String(val)
    .replace(/\\/g, '\\\\')
    .replace(/\0/g, '\\0')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/'/g, "''");
  return `'${str}'`;
}

function buildSqlDumpFromSnapshot(snapshot: Record<string, unknown[]>): string {
  const lines: string[] = [
    `-- CreateBio (createbio.store) Non-Destructive SQL Backup`,
    `-- Generated At: ${new Date().toISOString()}`,
    `-- Engine: ${isMysqlEngine() ? 'MySQL/MariaDB' : 'SQLite'}`,
    '',
  ];

  for (const table of ALL_DATA_TABLES) {
    const rows = snapshot[table] || [];
    lines.push(`-- Table: ${table} (${rows.length} rows)`);
    for (const row of rows as Array<Record<string, unknown>>) {
      const cols = Object.keys(row);
      if (cols.length === 0) continue;
      const colList = cols.map((c) => `\`${c}\``).join(', ');
      const valList = cols.map((c) => escapeSqlVal(row[c])).join(', ');
      const insertKw = isMysqlEngine() ? 'INSERT IGNORE INTO' : 'INSERT OR IGNORE INTO';
      lines.push(`${insertKw} \`${table}\` (${colList}) VALUES (${valList});`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function encryptBufferAes256Gcm(plainBuffer: Buffer, secret: string): Buffer {
  const key = deriveAesKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([MAGIC_HEADER, iv, authTag, encrypted]);
}

export function decryptBufferAes256Gcm(encBuffer: Buffer, secret: string): Buffer {
  if (encBuffer.length < 36) {
    throw new Error('Encrypted backup file is truncated.');
  }
  if (!encBuffer.subarray(0, 8).equals(MAGIC_HEADER)) {
    throw new Error('Invalid encrypted backup magic header.');
  }
  const iv = encBuffer.subarray(8, 20);
  const authTag = encBuffer.subarray(20, 36);
  const ciphertext = encBuffer.subarray(36);
  const key = deriveAesKey(secret);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function verifyEncryptedBackupFileOnDisk(filePath: string): {
  valid: boolean;
  sha256: string;
  sizeBytes: number;
  error?: string;
} {
  try {
    if (!fs.existsSync(filePath)) {
      return { valid: false, sha256: '', sizeBytes: 0, error: 'Archive file missing on disk.' };
    }
    const raw = fs.readFileSync(filePath);
    const sha256 = crypto.createHash('sha256').update(raw).digest('hex');
    const { secret } = getBackupSecret();
    const decryptedGzip = decryptBufferAes256Gcm(raw, secret);
    const gunzippedTar = zlib.gunzipSync(decryptedGzip);
    if (gunzippedTar.length < 1024) {
      return { valid: false, sha256, sizeBytes: raw.length, error: 'Decompressed tar payload too small.' };
    }
    return { valid: true, sha256, sizeBytes: raw.length };
  } catch (err) {
    return {
      valid: false,
      sha256: '',
      sizeBytes: fs.existsSync(filePath) ? fs.statSync(filePath).size : 0,
      error: err instanceof Error ? err.message : 'Decryption or checksum verification failed.',
    };
  }
}

async function uploadToS3Compatible(
  archiveName: string,
  payload: Buffer,
  sha256Hex: string
): Promise<boolean> {
  const endpointRaw = (process.env.BACKUP_REMOTE_S3_ENDPOINT || '').trim().replace(/\/+$/, '');
  const bucket = (process.env.BACKUP_REMOTE_S3_BUCKET || '').trim();
  const region = (process.env.BACKUP_REMOTE_S3_REGION || 'auto').trim();
  const accessKey = (process.env.BACKUP_REMOTE_S3_ACCESS_KEY || '').trim();
  const secretKey = (process.env.BACKUP_REMOTE_S3_SECRET_KEY || '').trim();

  if (!endpointRaw || !bucket || !accessKey || !secretKey) {
    return false;
  }

  const parsedUrl = new URL(`${endpointRaw}/${bucket}/createbio-backups/${archiveName}`);
  const host = parsedUrl.host;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const service = 's3';

  const canonicalHeaders =
    `host:${host}\n` + `x-amz-content-sha256:${sha256Hex}\n` + `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = [
    'PUT',
    parsedUrl.pathname,
    '',
    canonicalHeaders,
    signedHeaders,
    sha256Hex,
  ].join('\n');

  const algorithm = 'AWS4-HMAC-SHA256';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    algorithm,
    amzDate,
    credentialScope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex'),
  ].join('\n');

  const hmac = (key: Buffer | string, msg: string) =>
    crypto.createHmac('sha256', key).update(msg).digest();

  const kDate = hmac(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const authorization = `${algorithm} Credential=${accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(parsedUrl.toString(), {
    method: 'PUT',
    headers: {
      Host: host,
      'Content-Type': 'application/octet-stream',
      'x-amz-date': amzDate,
      'x-amz-content-sha256': sha256Hex,
      Authorization: authorization,
    },
    body: new Uint8Array(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`External S3/R2 upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  return true;
}

async function sendFailureAlert(errorMessage: string): Promise<void> {
  const webhookUrl = (process.env.ALERT_WEBHOOK_URL || '').trim();
  if (!webhookUrl) return;
  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service: 'createbio.store',
        severity: 'critical',
        event: 'backup_failed',
        message: errorMessage,
        timestamp: new Date().toISOString(),
        alertEmail: (process.env.ALERT_EMAIL || '').trim() || undefined,
      }),
    });
  } catch {
    // Non-blocking alert attempt
  }
}

function enforceRetentionPolicy(retentionDays: number, keepFilename: string): number {
  const backupDir = getBackupsBaseDir();
  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  let prunedCount = 0;

  for (const name of fs.readdirSync(backupDir)) {
    if (!name.startsWith('createbio-backup-')) continue;
    if (name === keepFilename || name === `${keepFilename}.sha256`) continue;
    const fullPath = path.join(backupDir, name);
    try {
      const stat = fs.statSync(fullPath);
      if (stat.isFile() && stat.mtimeMs < cutoffMs) {
        fs.unlinkSync(fullPath);
        prunedCount += 1;
      }
    } catch {
      // ignore single file unlink errors
    }
  }
  return prunedCount;
}

export async function runAutomatedBackup(
  triggeredBy: 'cron' | 'manual' = 'manual',
  backupType: 'full' | 'database' | 'uploads' = 'full'
): Promise<BackupLogRow> {
  const startMs = Date.now();
  const backupDir = getBackupsBaseDir();
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const archiveName = `createbio-backup-${backupType}-${ts}.tar.gz.enc`;
  const archivePath = path.join(backupDir, archiveName);

  let dbSizeBytes = 0;
  let uploadsSizeBytes = 0;
  let totalSizeBytes = 0;
  let sha256Checksum = '';
  let verified = 0;
  let externalStatus = 'local_only';

  try {
    const entries: Array<{ name: string; content: Buffer }> = [];

    // 1. Database Backup (SQLite binary + SQL/JSON dump OR MySQL SQL/JSON dump)
    if (backupType === 'full' || backupType === 'database') {
      const snapshot = await getAllTableSnapshots();
      const jsonBuf = Buffer.from(
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            engine: isMysqlEngine() ? 'mysql' : 'sqlite',
            tables: snapshot,
          },
          null,
          2
        ),
        'utf8'
      );
      const sqlBuf = Buffer.from(buildSqlDumpFromSnapshot(snapshot), 'utf8');
      entries.push({ name: 'database/snapshot.json', content: jsonBuf });
      entries.push({ name: 'database/dump.sql', content: sqlBuf });
      dbSizeBytes += jsonBuf.length + sqlBuf.length;

      const sqlite = getSqliteInstance();
      if (sqlite) {
        const tmpDbCopy = path.join(backupDir, `.tmp-sqlite-${ts}.db`);
        await sqlite.backup(tmpDbCopy);
        const rawDb = fs.readFileSync(tmpDbCopy);
        fs.unlinkSync(tmpDbCopy);
        entries.push({ name: 'database/createbio.db', content: rawDb });
        dbSizeBytes += rawDb.length;
      }
    }

    // 2. Server File Storage (User Uploaded Photos & Documents)
    if (backupType === 'full' || backupType === 'uploads') {
      const uploadsDir = getUploadsBaseDir();
      const walkUploads = (dir: string) => {
        if (!fs.existsSync(dir)) return;
        for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, item.name);
          if (item.isDirectory()) {
            walkUploads(full);
          } else if (item.isFile()) {
            const rel = path.relative(uploadsDir, full).replace(/\\/g, '/');
            const buf = fs.readFileSync(full);
            uploadsSizeBytes += buf.length;
            entries.push({ name: `uploads/${rel}`, content: buf });
          }
        }
      };
      walkUploads(uploadsDir);
    }

    // 3. Website Configuration & Server Manifest (No secret literals exposed)
    const runtimeInfo = await getDatabaseRuntimeInfo();
    const uploadsStats = getUploadsDiskStats();
    const manifestBuf = Buffer.from(
      JSON.stringify(
        {
          app: 'createbio.store',
          backupType,
          triggeredBy,
          createdAt: new Date().toISOString(),
          dbEngine: runtimeInfo.engine,
          dbLocation: isMysqlEngine() ? 'Hostinger MySQL' : path.basename(runtimeInfo.location),
          tableRowCounts: runtimeInfo.tables,
          uploadsFileCount: uploadsStats.fileCount,
          retentionDays: getBackupRetentionDays(),
        },
        null,
        2
      ),
      'utf8'
    );
    entries.push({ name: 'config/manifest.json', content: manifestBuf });

    // 4. Pack into tar.gz & Encrypt AES-256-GCM
    const tarBuf = createTarBuffer(entries);
    const gzipBuf = zlib.gzipSync(tarBuf, { level: 6 });
    const { secret, source: keySource } = getBackupSecret();
    const encryptedBuf = encryptBufferAes256Gcm(gzipBuf, secret);

    fs.writeFileSync(archivePath, encryptedBuf, { mode: 0o600 });

    // 5. Verify integrity immediately from disk
    const check = verifyEncryptedBackupFileOnDisk(archivePath);
    if (!check.valid) {
      throw new Error(check.error || 'Encrypted archive failed post-write integrity verification.');
    }

    verified = 1;
    sha256Checksum = check.sha256;
    totalSizeBytes = check.sizeBytes;
    fs.writeFileSync(`${archivePath}.sha256`, `${sha256Checksum}  ${archiveName}\n`, {
      mode: 0o600,
    });

    // 6. Optional External Off-Site Encrypted Copy (S3/R2/B2 or Webhook)
    const s3Configured = Boolean(
      (process.env.BACKUP_REMOTE_S3_ENDPOINT || '').trim() &&
        (process.env.BACKUP_REMOTE_S3_BUCKET || '').trim()
    );
    const webhookRemote = (process.env.BACKUP_REMOTE_WEBHOOK_URL || '').trim();

    if (s3Configured) {
      try {
        await uploadToS3Compatible(archiveName, encryptedBuf, sha256Checksum);
        externalStatus = 'synced_s3';
      } catch (extErr) {
        externalStatus = 'external_sync_failed';
        appendBackupTextLog(
          `WARN external S3 copy failed for ${archiveName}: ${
            extErr instanceof Error ? extErr.message : String(extErr)
          }`
        );
      }
    } else if (webhookRemote) {
      try {
        const resp = await fetch(webhookRemote, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-CreateBio-Backup-Name': archiveName,
            'X-CreateBio-SHA256': sha256Checksum,
          },
          body: new Uint8Array(encryptedBuf),
        });
        externalStatus = resp.ok ? 'synced_webhook' : 'external_sync_failed';
      } catch {
        externalStatus = 'external_sync_failed';
      }
    }

    // 7. Enforce 30-day retention policy
    const prunedCount = enforceRetentionPolicy(getBackupRetentionDays(), archiveName);
    const durationMs = Date.now() - startMs;
    const notes = `Encrypted (${keySource === 'env' ? 'ENV key' : 'server keyfile'}) & verified SHA-256.${
      prunedCount > 0 ? ` Pruned ${prunedCount} expired file(s) > ${getBackupRetentionDays()}d.` : ''
    }`;

    const inserted = await dbRun(
      `INSERT INTO backup_logs (
        backup_type, status, archive_name, db_size_bytes, uploads_size_bytes,
        total_size_bytes, sha256_checksum, encrypted, verified, external_status,
        triggered_by, alert_acknowledged, duration_ms, notes
      ) VALUES (?, 'success', ?, ?, ?, ?, ?, 1, ?, ?, ?, 0, ?, ?)`,
      [
        backupType,
        archiveName,
        dbSizeBytes,
        uploadsSizeBytes,
        totalSizeBytes,
        sha256Checksum,
        verified,
        externalStatus,
        triggeredBy,
        durationMs,
        notes,
      ]
    );

    appendBackupTextLog(
      `SUCCESS type=${backupType} by=${triggeredBy} file=${archiveName} size=${totalSizeBytes} sha256=${sha256Checksum} external=${externalStatus}`
    );

    await logUserActivity(
      null,
      triggeredBy === 'manual' ? 'admin' : 'system',
      'backup_completed',
      `Backup ${archiveName} (${totalSizeBytes} bytes, verified)`
    );

    const row = await dbGet<BackupLogRow>('SELECT * FROM backup_logs WHERE id = ?', [
      inserted.lastInsertId,
    ]);
    return row!;
  } catch (err) {
    const durationMs = Date.now() - startMs;
    const message = err instanceof Error ? err.message : 'Backup execution failed.';

    const inserted = await dbRun(
      `INSERT INTO backup_logs (
        backup_type, status, archive_name, db_size_bytes, uploads_size_bytes,
        total_size_bytes, sha256_checksum, encrypted, verified, external_status,
        triggered_by, alert_acknowledged, duration_ms, notes
      ) VALUES (?, 'failed', ?, ?, ?, ?, ?, 0, 0, 'failed', ?, 0, ?, ?)`,
      [
        backupType,
        archiveName,
        dbSizeBytes,
        uploadsSizeBytes,
        totalSizeBytes,
        sha256Checksum,
        triggeredBy,
        durationMs,
        message,
      ]
    );

    appendBackupTextLog(`FAILED type=${backupType} by=${triggeredBy} error=${message}`);
    await sendFailureAlert(message);

    const row = await dbGet<BackupLogRow>('SELECT * FROM backup_logs WHERE id = ?', [
      inserted.lastInsertId,
    ]);
    return row!;
  }
}

export function getNextScheduledBackupIso(): string {
  const hourUtc = getBackupCronHourUtc();
  const now = new Date();
  const candidate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hourUtc, 0, 0)
  );
  if (candidate.getTime() <= now.getTime()) {
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }
  return candidate.toISOString();
}

export async function getAdminBackupOverview() {
  const [logs, deploymentLogs, integrity, runtimeInfo] = await Promise.all([
    dbAll<BackupLogRow>('SELECT * FROM backup_logs ORDER BY id DESC LIMIT 60'),
    dbAll<DeploymentLogRow>('SELECT * FROM deployment_logs ORDER BY id DESC LIMIT 15'),
    runDataIntegrityCheck(),
    getDatabaseRuntimeInfo(),
  ]);
  const lastSuccess = logs.find((l) => l.status === 'success') || null;
  const activeFailureAlert =
    logs.find((l) => l.status === 'failed' && !l.alert_acknowledged) || null;
  const uploadsStats = getUploadsDiskStats();
  const backupDir = getBackupsBaseDir();

  const remoteConfigured = Boolean(
    ((process.env.BACKUP_REMOTE_S3_ENDPOINT || '').trim() &&
      (process.env.BACKUP_REMOTE_S3_BUCKET || '').trim()) ||
      (process.env.BACKUP_REMOTE_WEBHOOK_URL || '').trim()
  );

  return {
    summary: {
      lastSuccessfulAt: lastSuccess?.created_at || null,
      lastSuccessArchive: lastSuccess?.archive_name || null,
      lastSuccessSizeBytes: lastSuccess?.total_size_bytes || 0,
      nextScheduledAt: getNextScheduledBackupIso(),
      cronScheduleLabel: `Daily at ${String(getBackupCronHourUtc()).padStart(2, '0')}:00 UTC`,
      retentionDays: getBackupRetentionDays(),
      dbConnected: integrity.dbConnected,
      dbEngine: runtimeInfo.engine,
      dbPersistent: integrity.dbPersistent,
      dbOutsideGit: integrity.dbOutsideGit,
      dbLocation: isMysqlEngine() ? getDbLocation().replace(/:[^@]*@/, ':***@') : runtimeInfo.location,
      dbSizeBytes: runtimeInfo.dbSizeBytes,
      dbTables: runtimeInfo.tables,
      dbBackupStatus: lastSuccess ? 'verified' : 'pending_first_backup',
      totalUsers: integrity.counts.users,
      totalAdmins: integrity.counts.admins,
      totalBiodatas: integrity.counts.biodatas,
      totalFiles: integrity.counts.files,
      integrityStatus: integrity.status,
      integrityChecks: integrity.checks,
      integrityCheckedAt: integrity.checkedAt,
      uploadsDir: uploadsStats.uploadsDir,
      uploadsOutsideGit: uploadsStats.outsideGitRepo,
      uploadsFileCount: uploadsStats.fileCount,
      uploadsSizeBytes: uploadsStats.totalBytes,
      uploadsBackupStatus: lastSuccess ? 'verified' : 'pending_first_backup',
      backupsDir: backupDir,
      backupsOutsideGit: isBackupsOutsideGitRepo(),
      encryptionKeyFromEnv: (process.env.BACKUP_ENCRYPTION_KEY || '').trim().length >= 16,
      externalStorageConfigured: remoteConfigured,
      activeFailureAlert,
    },
    logs,
    deployments: deploymentLogs,
  };
}

let schedulerStarted = false;

export function startBackupScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const checkDailySchedule = async () => {
    try {
      const now = new Date();
      const targetHour = getBackupCronHourUtc();
      const todayPrefix = now.toISOString().slice(0, 10);

      const recent = await dbGet<{ c: number }>(
        `SELECT COUNT(*) as c FROM backup_logs
         WHERE status = 'success' AND triggered_by = 'cron' AND created_at LIKE ?`,
        [`${todayPrefix}%`]
      );

      if (Number(recent?.c || 0) === 0 && now.getUTCHours() >= targetHour) {
        await runAutomatedBackup('cron', 'full');
      }
    } catch {
      // ignore background timer error
    }
  };

  setTimeout(() => {
    checkDailySchedule();
  }, 20_000);

  setInterval(() => {
    checkDailySchedule();
  }, 60 * 60 * 1000);
}
