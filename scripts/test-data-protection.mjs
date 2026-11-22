#!/usr/bin/env node
/**
 * CreateBio (createbio.store) — Phase 9 Isolated Data Protection & Redeploy Survival Test
 *
 * Completely isolated from workspace/production databases & storage:
 * - Creates a dedicated sandbox under os.tmpdir()
 * - Configures external persistent storage + external .env OUTSIDE both simulated Git checkouts
 * - Spawns production server.js from deploy-v1, writes user + admin + upload + biodata + encrypted backup
 * - Stops deploy-v1, destroys deploy-v1 checkout, and boots a brand-new clean checkout (deploy-v2)
 * - Verifies all users, admins, biodata, uploaded file bytes (SHA-256), and deployment_logs survived!
 * - Tests backup decryption + non-destructive SQLite restoration into a separate test DB and verifies all records.
 */

import assert from 'assert/strict';
import { execFileSync, spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';

const repoRoot = path.resolve(process.cwd());
const serverBundle = path.join(repoRoot, 'server.js');
const distDir = path.join(repoRoot, 'dist');
const pkgJson = path.join(repoRoot, 'package.json');
const nodeModulesDir = path.join(repoRoot, 'node_modules');

if (!fs.existsSync(serverBundle) || !fs.existsSync(distDir)) {
  console.error('Missing dist/ or server.js. Run `npm run build` before `node scripts/test-data-protection.mjs`.');
  process.exit(1);
}

// 1x1 valid PNG binary (passes strict magic-byte validator)
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const EXPECTED_PNG_SHA256 = crypto.createHash('sha256').update(PNG_1X1).digest('hex');

const SAMPLE_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF',
  'utf8'
);
const EXPECTED_PDF_SHA256 = crypto.createHash('sha256').update(SAMPLE_PDF).digest('hex');

function computeTotpCode(secretBase32, timestampMs = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = String(secretBase32).toUpperCase().replace(/[\s=-]+/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) throw new Error('Invalid base32 char');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const counter = Math.floor(timestampMs / 1000 / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac('sha1', Buffer.from(bytes)).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, '0');
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
  });
}

class CookieClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }

  _collectCookies(res) {
    const rawList =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : res.headers.get('set-cookie')
        ? [res.headers.get('set-cookie')]
        : [];
    for (const raw of rawList) {
      const pair = raw.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq === -1) continue;
      const name = pair.slice(0, eq).trim();
      const val = pair.slice(eq + 1).trim();
      if (!val || raw.toLowerCase().includes('max-age=0')) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  _cookieHeader() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async ensureCsrf() {
    const res = await this.request('GET', '/api/auth/csrf');
    assert.equal(res.status, 200, 'CSRF endpoint should return 200');
    return res.json.csrfToken;
  }

  async request(method, endpoint, body = undefined, extraHeaders = {}) {
    const headers = { ...extraHeaders };
    const cookieStr = this._cookieHeader();
    if (cookieStr) headers.Cookie = cookieStr;
    if (method !== 'GET' && method !== 'HEAD') {
      const csrf = this.cookies.get('cb_csrf');
      if (csrf && !headers['X-CSRF-Token']) {
        headers['X-CSRF-Token'] = csrf;
      }
      if (body !== undefined && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
    }
    const res = await fetch(`${this.baseUrl}${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    });
    this._collectCookies(res);
    const buf = Buffer.from(await res.arrayBuffer());
    let json = null;
    try {
      json = JSON.parse(buf.toString('utf8'));
    } catch {
      json = null;
    }
    return { status: res.status, ok: res.ok, headers: res.headers, json, buffer: buf };
  }
}

function prepareIsolatedDeploymentDir(deployDir) {
  fs.mkdirSync(deployDir, { recursive: true });
  fs.copyFileSync(serverBundle, path.join(deployDir, 'server.js'));
  fs.copyFileSync(pkgJson, path.join(deployDir, 'package.json'));
  fs.cpSync(distDir, path.join(deployDir, 'dist'), { recursive: true });
  if (fs.existsSync(nodeModulesDir)) {
    fs.symlinkSync(nodeModulesDir, path.join(deployDir, 'node_modules'), 'dir');
  }
}

async function waitForServerReady(baseUrl, childProc) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (childProc.exitCode !== null) {
      throw new Error(`Test server exited prematurely with code ${childProc.exitCode}`);
    }
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return await r.json();
    } catch {
      // retry until bound
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for server at ${baseUrl}`);
}

async function stopServer(childProc) {
  if (!childProc || childProc.exitCode !== null) return;
  childProc.kill('SIGTERM');
  await new Promise((resolve) => {
    const t = setTimeout(() => {
      if (childProc.exitCode === null) childProc.kill('SIGKILL');
      resolve();
    }, 3000);
    childProc.once('exit', () => {
      clearTimeout(t);
      resolve();
    });
  });
}

async function main() {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'createbio-protect-test-'));
  const storageRoot = path.join(sandbox, 'persistent-storage');
  const deployV1 = path.join(sandbox, 'deploy-v1');
  const deployV2 = path.join(sandbox, 'deploy-v2');
  const restoreExtractDir = path.join(sandbox, 'restore-extract');
  const restoreDbPath = path.join(sandbox, 'restore-db-verify', 'restored.db');

  let procV1 = null;
  let procV2 = null;

  try {
    fs.mkdirSync(storageRoot, { recursive: true });
    const port = await getFreePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    const testSecret = crypto.randomBytes(32).toString('hex');
    const testBackupKey = crypto.randomBytes(32).toString('hex');

    // Write external .env OUTSIDE both deployV1 and deployV2
    fs.writeFileSync(
      path.join(storageRoot, '.env'),
      [
        `PORT=${port}`,
        `NODE_ENV=production`,
        `APP_URL=${baseUrl}`,
        `SESSION_SECRET=${testSecret}`,
        `BACKUP_ENCRYPTION_KEY=${testBackupKey}`,
        `CREATEBIO_STORAGE_ROOT=${storageRoot}`,
        `UPLOADS_DIR=${path.join(storageRoot, 'uploads')}`,
        `BACKUP_DIR=${path.join(storageRoot, 'backups')}`,
      ].join('\n'),
      { mode: 0o600 }
    );

    const isolatedEnv = {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'production',
      APP_URL: baseUrl,
      CREATEBIO_STORAGE_ROOT: storageRoot,
      UPLOADS_DIR: path.join(storageRoot, 'uploads'),
      BACKUP_DIR: path.join(storageRoot, 'backups'),
      BACKUP_ENCRYPTION_KEY: testBackupKey,
      SESSION_SECRET: testSecret,
      // Explicitly clear any MYSQL_* or SQLITE_DB_PATH inherited from host to force clean sandbox isolation
      MYSQL_HOST: '',
      MYSQL_DATABASE: '',
      MYSQL_USER: '',
      MYSQL_PASSWORD: '',
      SQLITE_DB_PATH: '',
      GITHUB_SHA: 'commit-v1-test',
    };

    // Step 1: Boot Release V1
    prepareIsolatedDeploymentDir(deployV1);
    procV1 = spawn(process.execPath, ['server.js'], {
      cwd: deployV1,
      env: isolatedEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const healthV1 = await waitForServerReady(baseUrl, procV1);
    assert.equal(healthV1.dbConnected, true, 'V1 health dbConnected must be true');
    assert.equal(healthV1.dbPersistent, true, 'V1 DB must be isolated outside deployV1 Git folder');
    console.log('[1/8] V1 server booted with isolated storage outside Git directory.');

    // Step 2: Register User + Upload Portrait + Create Biodata
    const userClient = new CookieClient(baseUrl);
    await userClient.ensureCsrf();
    const userEmail = 'protect-user@createbio.test';
    const userPass = 'StrongUserPass123!';
    const reg = await userClient.request('POST', '/api/auth/register', {
      name: 'Aarav Sen',
      email: userEmail,
      password: userPass,
      consentGiven: true,
    });
    assert.equal(reg.status, 201, `User registration failed: ${JSON.stringify(reg.json)}`);
    assert.equal(reg.json.sessionTimeoutSeconds, 1200, 'User session timeout must be 20 minutes (1200s)');

    const userMe = await userClient.request('GET', '/api/auth/me');
    assert.equal(userMe.status, 200);
    assert.equal(userMe.json.sessionTimeoutSeconds, 1200, '/api/auth/me must confirm 20-minute timeout');

    const uploadRes = await userClient.request('POST', '/api/files/upload', {
      originalName: 'portrait-test.png',
      mimeType: 'image/png',
      base64Data: `data:image/png;base64,${PNG_1X1.toString('base64')}`,
      category: 'portrait',
    });
    assert.equal(uploadRes.status, 201, `Portrait upload failed: ${JSON.stringify(uploadRes.json)}`);
    const uploadedFileId = uploadRes.json.file.id;
    const uploadedFileUrl = uploadRes.json.file.url;

    const bioRes = await userClient.request('POST', '/api/biodatas', {
      title: 'Aarav Sen — Permanent Test Biodata',
      templateSlug: 'classic-gold',
      language: 'English',
      data: {
        personal: {
          fullName: 'Aarav Sen',
          dob: '1997-04-12',
          photoUrl: uploadedFileUrl,
        },
        education: { highestQualification: 'B.Tech Computer Science' },
        family: { fatherName: 'Subrata Sen' },
        contact: { email: userEmail, phone: '+91 9876543210' },
      },
    });
    assert.equal(bioRes.status, 201, `Biodata save failed: ${JSON.stringify(bioRes.json)}`);
    const biodataId = bioRes.json.biodata.id;

    // Auto-save PDF document & confirm identical SHA-256 deduplication
    const pdfUploadRes = await userClient.request('POST', '/api/files/upload', {
      originalName: 'aarav-sen-createbio.pdf',
      mimeType: 'application/pdf',
      base64Data: `data:application/pdf;base64,${SAMPLE_PDF.toString('base64')}`,
      category: 'document',
      biodataId,
    });
    assert.equal(pdfUploadRes.status, 201, `PDF document auto-save failed: ${JSON.stringify(pdfUploadRes.json)}`);
    const uploadedPdfId = pdfUploadRes.json.file.id;

    const pdfDupRes = await userClient.request('POST', '/api/files/upload', {
      originalName: 'aarav-sen-createbio.pdf',
      mimeType: 'application/pdf',
      base64Data: `data:application/pdf;filename=generated.pdf;base64,${SAMPLE_PDF.toString('base64')}`,
      category: 'document',
      biodataId,
    });
    assert.equal(pdfDupRes.status, 201);
    assert.equal(pdfDupRes.json.file.id, uploadedPdfId, 'Unchanged PDF re-download must deduplicate cleanly');
    console.log('[2/8] Registered user, uploaded portrait, saved biodata, and auto-saved PDF document.');

    // Step 3: Bootstrap Admin + Verify Overview + Create & Verify Encrypted Full Backup
    const adminClient = new CookieClient(baseUrl);
    await adminClient.ensureCsrf();
    const adminEmail = 'protect-admin@createbio.test';
    const adminPass = 'SuperSecureAdminPass123!';
    const bootRes = await adminClient.request('POST', '/api/admin/bootstrap', {
      name: 'CreateBio SuperAdmin',
      email: adminEmail,
      password: adminPass,
    });
    assert.equal(bootRes.status, 201, `Admin bootstrap failed: ${JSON.stringify(bootRes.json)}`);
    assert.equal(bootRes.json.sessionTimeoutSeconds, 600, 'Admin session timeout must stay 10 minutes (600s)');

    // Enable Admin TOTP 2FA before V1->V2 redeploy to confirm 2FA configuration persists cleanly
    const tfaStatusBefore = await adminClient.request('GET', '/api/admin/2fa/status');
    assert.equal(tfaStatusBefore.status, 200);
    assert.equal(tfaStatusBefore.json.enabled, false);

    const tfaSetup = await adminClient.request('POST', '/api/admin/2fa/setup');
    assert.equal(tfaSetup.status, 200);
    assert.ok(tfaSetup.json.secret && tfaSetup.json.setupToken && tfaSetup.json.otpauthUri);

    const tfaCodeV1 = computeTotpCode(tfaSetup.json.secret);
    const tfaEnable = await adminClient.request('POST', '/api/admin/2fa/enable', {
      setupToken: tfaSetup.json.setupToken,
      code: tfaCodeV1,
      currentPassword: adminPass,
    });
    assert.equal(tfaEnable.status, 200, `Admin 2FA enable failed: ${JSON.stringify(tfaEnable.json)}`);
    assert.equal(tfaEnable.json.enabled, true);
    assert.equal(tfaEnable.json.recoveryCodes.length, 8);
    const adminTotpSecret = tfaSetup.json.secret;
    const recoveryCodes = tfaEnable.json.recoveryCodes;

    const runBkpRes = await adminClient.request('POST', '/api/admin/backups/run', {
      backupType: 'full',
    });
    assert.equal(runBkpRes.status, 201, `Backup run failed: ${JSON.stringify(runBkpRes.json)}`);
    const backupLog = runBkpRes.json.log;
    assert.equal(backupLog.status, 'success');
    assert.equal(backupLog.encrypted, 1);
    assert.equal(backupLog.verified, 1);

    const verifyBkpRes = await adminClient.request(
      'POST',
      `/api/admin/backups/${backupLog.id}/verify`
    );
    assert.equal(verifyBkpRes.status, 200);
    assert.equal(verifyBkpRes.json.valid, true, 'Backup verification endpoint must confirm valid archive');

    const integrityV1 = await adminClient.request('POST', '/api/admin/integrity-check');
    assert.equal(integrityV1.status, 200);
    assert.equal(integrityV1.json.status, 'ok');
    assert.deepEqual(integrityV1.json.counts, { users: 1, admins: 1, biodatas: 1, files: 2 });
    console.log('[3/8] Admin bootstrapped, 2FA enabled, full encrypted backup created & verified.');

    // Step 4: Simulate Hostinger GitHub Deployment Replacement (Destroy V1, Boot Brand-New Clean V2 Checkout)
    await stopServer(procV1);
    procV1 = null;
    fs.rmSync(deployV1, { recursive: true, force: true });
    assert.equal(fs.existsSync(deployV1), false, 'Old deployment folder deploy-v1 must be completely removed');

    prepareIsolatedDeploymentDir(deployV2);
    const v2Port = await getFreePort();
    const v2BaseUrl = `http://127.0.0.1:${v2Port}`;
    const v2Env = {
      ...isolatedEnv,
      PORT: String(v2Port),
      APP_URL: v2BaseUrl,
      GITHUB_SHA: 'commit-v2-redeployed',
    };
    // Remove UPLOADS_DIR & BACKUP_DIR from v2Env so we ALSO prove external storage/.env auto-loading works!
    delete v2Env.UPLOADS_DIR;
    delete v2Env.BACKUP_DIR;
    delete v2Env.BACKUP_ENCRYPTION_KEY;
    // Update external .env APP_URL to match v2BaseUrl
    fs.writeFileSync(
      path.join(storageRoot, '.env'),
      [
        `PORT=${v2Port}`,
        `NODE_ENV=production`,
        `APP_URL=${v2BaseUrl}`,
        `SESSION_SECRET=${testSecret}`,
        `BACKUP_ENCRYPTION_KEY=${testBackupKey}`,
        `CREATEBIO_STORAGE_ROOT=${storageRoot}`,
      ].join('\n'),
      { mode: 0o600 }
    );

    procV2 = spawn(process.execPath, ['server.js'], {
      cwd: deployV2,
      env: v2Env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const healthV2 = await waitForServerReady(v2BaseUrl, procV2);
    assert.equal(healthV2.dbConnected, true);
    assert.equal(healthV2.dbPersistent, true);
    console.log('[4/8] Simulated full GitHub code replacement into brand-new clean deploy-v2 directory.');

    // Step 5: Verify Post-Deploy Survival (User Login, Biodata Fetch, Portrait Bytes, Admin Login, Deployment Logs)
    const postUser = new CookieClient(v2BaseUrl);
    await postUser.ensureCsrf();
    const loginRes = await postUser.request('POST', '/api/auth/login', {
      email: userEmail,
      password: userPass,
    });
    assert.equal(loginRes.status, 200, `User login failed after deploy: ${JSON.stringify(loginRes.json)}`);
    assert.equal(loginRes.json.sessionTimeoutSeconds, 1200, 'Post-deploy user login must use 20-minute timeout (1200s)');

    const listBioRes = await postUser.request('GET', '/api/biodatas');
    assert.equal(listBioRes.status, 200);
    assert.equal(listBioRes.json.biodatas.length, 1);
    assert.equal(listBioRes.json.biodatas[0].id, biodataId);
    assert.equal(listBioRes.json.biodatas[0].title, 'Aarav Sen — Permanent Test Biodata');

    const fileFetch = await postUser.request('GET', `/api/files/${uploadedFileId}`);
    assert.equal(fileFetch.status, 200, 'Uploaded portrait must still be served after deploy');
    const fetchedSha = crypto.createHash('sha256').update(fileFetch.buffer).digest('hex');
    assert.equal(fetchedSha, EXPECTED_PNG_SHA256, 'Uploaded portrait SHA-256 bytes must match exactly');

    const pdfFetch = await postUser.request('GET', `/api/files/${uploadedPdfId}?download=1`);
    assert.equal(pdfFetch.status, 200, 'Auto-saved PDF must still be downloadable after deploy');
    assert.ok(
      String(pdfFetch.headers.get('content-disposition') || '').includes('attachment'),
      '?download=1 must emit attachment Content-Disposition'
    );
    const fetchedPdfSha = crypto.createHash('sha256').update(pdfFetch.buffer).digest('hex');
    assert.equal(fetchedPdfSha, EXPECTED_PDF_SHA256, 'Auto-saved PDF SHA-256 bytes must match exactly');
    console.log('[5/8] Verified user login (20m), biodata, portrait bytes, and auto-saved PDF survived deployment.');

    // Step 6: Verify Admin 2FA Login Challenge + Recovery Code + Counts & Deployment History
    const statusV2 = await postUser.request('GET', '/api/admin/status');
    assert.equal(statusV2.json.needsSetup, false, 'Admin setup flag MUST remain false after redeploy');

    const postAdmin = new CookieClient(v2BaseUrl);
    await postAdmin.ensureCsrf();
    const adminLoginRes = await postAdmin.request('POST', '/api/admin/login', {
      email: adminEmail,
      password: adminPass,
    });
    assert.equal(adminLoginRes.status, 200, `Admin login failed after deploy: ${JSON.stringify(adminLoginRes.json)}`);
    assert.equal(adminLoginRes.json.requires2FA, true, 'Admin 2FA requirement MUST survive redeploy');
    assert.ok(adminLoginRes.json.challengeToken, 'Must issue 2FA challenge token');

    // Before completing 2FA, /api/admin/backups MUST reject with 401
    const unauthedAdminCheck = await postAdmin.request('GET', '/api/admin/backups');
    assert.equal(unauthedAdminCheck.status, 401, 'Admin console must remain locked until 2FA code is verified');

    // Wrong 2FA code must fail
    const bad2fa = await postAdmin.request('POST', '/api/admin/login/verify-2fa', {
      challengeToken: adminLoginRes.json.challengeToken,
      code: '000000',
    });
    assert.equal(bad2fa.status, 401, 'Wrong 2FA code must be rejected');

    // Valid TOTP code must succeed
    const good2fa = await postAdmin.request('POST', '/api/admin/login/verify-2fa', {
      challengeToken: adminLoginRes.json.challengeToken,
      code: computeTotpCode(adminTotpSecret),
    });
    assert.equal(good2fa.status, 200, `Valid 2FA verification failed: ${JSON.stringify(good2fa.json)}`);
    assert.equal(good2fa.json.sessionTimeoutSeconds, 600, 'Admin timeout must stay 10 minutes (600s)');
    assert.equal(good2fa.json.admin.twoFactorEnabled, true);

    const overviewRes = await postAdmin.request('GET', '/api/admin/backups');
    assert.equal(overviewRes.status, 200);
    assert.equal(overviewRes.json.summary.totalUsers, 1);
    assert.equal(overviewRes.json.summary.totalAdmins, 1);
    assert.equal(overviewRes.json.summary.totalBiodatas, 1);
    assert.equal(overviewRes.json.summary.totalFiles, 2);
    assert.equal(overviewRes.json.deployments.length >= 2, true, 'Both v1 and v2 boots logged in deployment_logs');

    // Test single-use recovery code login + consumption
    const recoveryClient = new CookieClient(v2BaseUrl);
    await recoveryClient.ensureCsrf();
    const recLogin1 = await recoveryClient.request('POST', '/api/admin/login', {
      email: adminEmail,
      password: adminPass,
    });
    const recVerify1 = await recoveryClient.request('POST', '/api/admin/login/verify-2fa', {
      challengeToken: recLogin1.json.challengeToken,
      code: recoveryCodes[0],
    });
    assert.equal(recVerify1.status, 200, 'Single-use recovery code login must succeed');
    assert.equal(recVerify1.json.usedRecoveryCode, true);

    const recStatusAfter = await recoveryClient.request('GET', '/api/admin/2fa/status');
    assert.equal(recStatusAfter.json.recoveryCodesRemaining, 7, 'Used recovery code must be consumed');

    const recReuse = await recoveryClient.request('POST', '/api/admin/login/verify-2fa', {
      challengeToken: recLogin1.json.challengeToken,
      code: recoveryCodes[0],
    });
    assert.equal(recReuse.status, 401, 'Reusing consumed recovery code must be rejected');
    console.log('[6/8] Verified admin credentials, 2FA TOTP & recovery codes, telemetry, and deployment_logs.');

    // Step 7: Run Post-Deploy Verification Script against V2
    execFileSync(process.execPath, [path.join(repoRoot, 'scripts/post-deploy-verify.mjs'), '--url', v2BaseUrl], {
      stdio: 'inherit',
    });
    console.log('[7/8] Post-deploy HTTP verification script passed against clean deployment V2.');

    // Step 8: Test Encrypted Backup Decryption & Restoration into a SEPARATE Blank Database
    await stopServer(procV2);
    procV2 = null;

    const archivePath = path.join(storageRoot, 'backups', backupLog.archive_name);
    execFileSync(
      process.execPath,
      [
        path.join(repoRoot, 'scripts/restore-backup.mjs'),
        archivePath,
        '--extract-dir',
        restoreExtractDir,
        '--restore-sqlite-target',
        restoreDbPath,
      ],
      {
        env: { ...process.env, BACKUP_ENCRYPTION_KEY: testBackupKey },
        stdio: 'inherit',
      }
    );

    const restoredDb = new Database(restoreDbPath, { readonly: true });
    try {
      const rUsers = restoredDb.prepare('SELECT email FROM users').all();
      const rAdmins = restoredDb.prepare('SELECT email FROM admin_users').all();
      const rBios = restoredDb.prepare('SELECT title FROM biodata_profiles').all();
      const rFiles = restoredDb
        .prepare('SELECT file_category, storage_rel_path, sha256 FROM user_files ORDER BY id ASC')
        .all();
      assert.equal(rUsers.length, 1);
      assert.equal(rUsers[0].email, userEmail);
      assert.equal(rAdmins.length, 1);
      assert.equal(rAdmins[0].email, adminEmail);
      assert.equal(rBios.length, 1);
      assert.equal(rBios[0].title, 'Aarav Sen — Permanent Test Biodata');
      assert.equal(rFiles.length, 2);
      const portraitRec = rFiles.find((f) => f.file_category === 'portrait');
      const docRec = rFiles.find((f) => f.file_category === 'document');
      assert.ok(portraitRec && docRec, 'Both portrait and PDF document records must restore cleanly');
      const extractedPortrait = path.join(restoreExtractDir, 'uploads', portraitRec.storage_rel_path);
      const extractedPdf = path.join(restoreExtractDir, 'uploads', docRec.storage_rel_path);
      assert.equal(fs.existsSync(extractedPortrait), true, 'Uploaded photo must exist inside restored backup');
      assert.equal(fs.existsSync(extractedPdf), true, 'Auto-saved PDF must exist inside restored backup');
      assert.equal(
        crypto.createHash('sha256').update(fs.readFileSync(extractedPortrait)).digest('hex'),
        EXPECTED_PNG_SHA256
      );
      assert.equal(
        crypto.createHash('sha256').update(fs.readFileSync(extractedPdf)).digest('hex'),
        EXPECTED_PDF_SHA256
      );
    } finally {
      restoredDb.close();
    }
    console.log('[8/8] Encrypted backup decrypted and restored to separate verification DB cleanly.');

    console.log('\nALL 8 DATA PROTECTION, DEPLOYMENT SURVIVAL & RESTORE TESTS PASSED!\n');
  } finally {
    await stopServer(procV1);
    await stopServer(procV2);
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('\n[TEST FAILED]', err);
  process.exit(1);
});
