#!/usr/bin/env node
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  ensureCliEnvLoaded,
  getBackupsDir,
  getPersistentStorageRoot,
  getUploadsDir,
  isPathOutsideGitRepo,
  resolveSqliteDbPath,
} from './lib-env.mjs';

ensureCliEnvLoaded();

const args = new Set(process.argv.slice(2));
const scanOnly = args.has('--scan-only');
const runBackup = args.has('--with-backup');
const repoRoot = path.resolve(process.cwd());

const SCAN_DIRS = [
  'src/server',
  'scripts',
  'hostinger-deploy/database',
  'hostinger-deploy/backend',
];

const EXCLUDED_FILES = new Set([
  'scripts/pre-deploy-check.mjs',
  'scripts/test-data-protection.mjs',
]);

const DESTRUCTIVE_PATTERNS = [
  { name: 'DROP TABLE statement', regex: /\bDROP\s+TABLE\b/i },
  { name: 'DROP DATABASE statement', regex: /\bDROP\s+DATABASE\b/i },
  { name: 'TRUNCATE statement', regex: /\bTRUNCATE\s+(?:TABLE\s+)?[`"'\w]+/i },
  { name: 'PRAGMA writable_schema', regex: /\bPRAGMA\s+writable_schema\b/i },
  {
    name: 'Unconditional DELETE FROM critical table without WHERE clause',
    regex:
      /\bDELETE\s+FROM\s+[`"']?(users|admin_users|biodata_profiles|user_files|website_settings|payments|subscriptions|backup_logs|deployment_logs)[`"']?\s*(?:;|`|"|'|$)/i,
  },
];

function collectFiles(relDir) {
  const fullDir = path.join(repoRoot, relDir);
  if (!fs.existsSync(fullDir)) return [];
  const results = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && /\.(ts|tsx|js|mjs|sql|php|sh)$/i.test(entry.name)) {
        const rel = path.relative(repoRoot, full).replace(/\\/g, '/');
        if (!EXCLUDED_FILES.has(rel)) results.push(rel);
      }
    }
  };
  walk(fullDir);
  return results;
}

const failures = [];
const warnings = [];
const passed = [];

// 1. Scan source & SQL migrations for destructive SQL commands
const scannedFiles = SCAN_DIRS.flatMap(collectFiles);
for (const relPath of scannedFiles) {
  const content = fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
  const lines = content.split('\n');
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('--') || trimmed.startsWith('//') || trimmed.startsWith('*')) {
      return;
    }
    for (const pat of DESTRUCTIVE_PATTERNS) {
      if (pat.regex.test(line)) {
        failures.push(`${relPath}:${idx + 1} contains forbidden ${pat.name}: ${trimmed.slice(0, 120)}`);
      }
    }
  });
}
passed.push(`Scanned ${scannedFiles.length} server/SQL/PHP files: zero destructive SQL commands.`);

// 2. Verify .gitignore excludes secrets, SQLite DBs, uploads, and encrypted backups
const gitignorePath = path.join(repoRoot, '.gitignore');
if (!fs.existsSync(gitignorePath)) {
  failures.push('.gitignore file is missing.');
} else {
  const gi = fs.readFileSync(gitignorePath, 'utf8');
  const requiredIgnores = ['.env*', 'createbio.db*', 'createbio-storage/', 'uploads/', 'backups/', '*.enc'];
  for (const item of requiredIgnores) {
    if (!gi.includes(item)) {
      failures.push(`.gitignore missing required data-protection rule: ${item}`);
    }
  }
  passed.push('.gitignore protects .env*, local DB files, uploads, backups, and encrypted archives.');
}

// 3. Verify Hostinger MySQL schema.sql uses non-destructive IF NOT EXISTS + deployment_logs
const schemaPath = path.join(repoRoot, 'hostinger-deploy/database/schema.sql');
if (fs.existsSync(schemaPath)) {
  const schema = fs.readFileSync(schemaPath, 'utf8');
  if (!schema.includes('CREATE TABLE IF NOT EXISTS `deployment_logs`')) {
    failures.push('hostinger-deploy/database/schema.sql is missing CREATE TABLE IF NOT EXISTS `deployment_logs`.');
  } else {
    passed.push('hostinger-deploy/database/schema.sql uses safe CREATE TABLE IF NOT EXISTS definitions.');
  }
}

// 4. Runtime storage isolation checks (unless --scan-only CI mode)
if (!scanOnly) {
  const storageRoot = getPersistentStorageRoot();
  const uploadsDir = getUploadsDir();
  const backupsDir = getBackupsDir();

  if (!isPathOutsideGitRepo(storageRoot, repoRoot)) {
    failures.push(`Persistent storage root (${storageRoot}) sits inside Git repo (${repoRoot}).`);
  } else {
    passed.push(`Persistent storage root isolated outside Git repo: ${storageRoot}`);
  }

  if (!isPathOutsideGitRepo(uploadsDir, repoRoot)) {
    failures.push(`UPLOADS_DIR (${uploadsDir}) sits inside Git repo.`);
  }
  if (!isPathOutsideGitRepo(backupsDir, repoRoot)) {
    failures.push(`BACKUP_DIR (${backupsDir}) sits inside Git repo.`);
  }

  const useMysql = Boolean(
    (process.env.MYSQL_HOST || process.env.DB_HOST || '').trim() &&
      (process.env.MYSQL_DATABASE || process.env.DB_NAME || '').trim() &&
      (process.env.MYSQL_USER || process.env.DB_USER || '').trim()
  );
  if (useMysql) {
    passed.push('MySQL configuration present (primary DB independent of Git deployment files).');
  } else {
    const dbPath = resolveSqliteDbPath();
    if (!isPathOutsideGitRepo(dbPath, repoRoot)) {
      warnings.push(
        `SQLite fallback (${dbPath}) is inside the Git repo. Set MYSQL_* or move to ${path.join(
          storageRoot,
          'database',
          'createbio.db'
        )}.`
      );
    } else {
      passed.push(`SQLite fallback isolated outside Git repo: ${dbPath}`);
    }
  }

  if (runBackup) {
    console.log('Running pre-deploy encrypted backup...');
    execFileSync(process.execPath, [path.join(repoRoot, 'scripts/run-backup.mjs')], {
      stdio: 'inherit',
    });
    passed.push('Pre-deploy encrypted backup completed & verified.');
  }
}

console.log('\n=== CreateBio Pre-Deploy Data Protection Check ===');
for (const p of passed) console.log(`  [PASS] ${p}`);
for (const w of warnings) console.warn(`  [WARN] ${w}`);
for (const f of failures) console.error(`  [FAIL] ${f}`);
console.log('');

if (failures.length > 0) {
  console.error(`Pre-deploy check BLOCKED (${failures.length} critical violation(s)).`);
  process.exit(1);
}
