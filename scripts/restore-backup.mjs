#!/usr/bin/env node
import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const MAGIC_HEADER = Buffer.from('CBENC1\0\0', 'ascii');

function getBackupDir() {
  const configured = (process.env.BACKUP_DIR || '').trim();
  return configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), '..', 'createbio-storage', 'backups');
}

function getBackupSecret(archiveDir) {
  const envKey = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  if (envKey.length >= 16) return envKey;
  for (const dir of [archiveDir, getBackupDir()]) {
    const keyFile = path.join(dir, '.backup.key');
    if (fs.existsSync(keyFile)) {
      const k = fs.readFileSync(keyFile, 'utf8').trim();
      if (k.length >= 32) return k;
    }
  }
  throw new Error('BACKUP_ENCRYPTION_KEY or .backup.key file is required to decrypt backups.');
}

function decryptAes256Gcm(encBuffer, secret) {
  if (encBuffer.length < 36 || !encBuffer.subarray(0, 8).equals(MAGIC_HEADER)) {
    throw new Error('Not a valid CreateBio encrypted backup archive (CBENC1 header missing).');
  }
  const key = crypto.scryptSync(secret, 'createbio-backup-aes256-salt-v1', 32);
  const iv = encBuffer.subarray(8, 20);
  const authTag = encBuffer.subarray(20, 36);
  const ciphertext = encBuffer.subarray(36);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function parseTarEntries(tarBuffer) {
  const entries = [];
  let offset = 0;
  while (offset + 512 <= tarBuffer.length) {
    const header = tarBuffer.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const sizeOctal = header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim();
    const size = parseInt(sizeOctal || '0', 8);
    offset += 512;
    const content = tarBuffer.subarray(offset, offset + size);
    entries.push({ name: rawName, content });
    offset += Math.ceil(size / 512) * 512;
  }
  return entries;
}

function main() {
  const argv = process.argv.slice(2);
  const fileArg = argv.find((a) => !a.startsWith('--'));
  const extractIdx = argv.indexOf('--extract-dir');
  const extractDir = extractIdx !== -1 ? argv[extractIdx + 1] : null;
  const verifyOnly = argv.includes('--verify-only') || !extractDir;

  if (!fileArg) {
    console.error('Usage: node scripts/restore-backup.mjs <path-to-archive.tar.gz.enc> [--verify-only | --extract-dir <dir>]');
    process.exit(1);
  }

  const archivePath = path.resolve(fileArg);
  if (!fs.existsSync(archivePath)) {
    console.error(`Archive not found: ${archivePath}`);
    process.exit(1);
  }

  const encBuf = fs.readFileSync(archivePath);
  const sha256 = crypto.createHash('sha256').update(encBuf).digest('hex');
  const shaFile = `${archivePath}.sha256`;
  if (fs.existsSync(shaFile)) {
    const expected = fs.readFileSync(shaFile, 'utf8').trim().split(/\s+/)[0];
    if (expected && expected !== sha256) {
      console.error(`SHA-256 mismatch! Expected ${expected}, got ${sha256}`);
      process.exit(1);
    }
  }

  const secret = getBackupSecret(path.dirname(archivePath));
  const gzipBuf = decryptAes256Gcm(encBuf, secret);
  const tarBuf = zlib.gunzipSync(gzipBuf);
  const entries = parseTarEntries(tarBuf);

  console.log(`Verified Archive: ${path.basename(archivePath)}`);
  console.log(`SHA-256: ${sha256}`);
  console.log(`Entries inside archive (${entries.length}):`);
  for (const e of entries) {
    console.log(`  - ${e.name} (${e.content.length} bytes)`);
  }

  if (!verifyOnly && extractDir) {
    const outRoot = path.resolve(extractDir);
    fs.mkdirSync(outRoot, { recursive: true });
    for (const e of entries) {
      const normalized = path.normalize(e.name).replace(/^(\.\.(\/|\\|$))+/, '');
      const dest = path.resolve(outRoot, normalized);
      if (!dest.startsWith(outRoot + path.sep)) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, e.content);
    }
    console.log(`\nExtracted all backup contents safely to: ${outRoot}`);
  }
}

main();
