import dotenv from 'dotenv';
import fs from 'fs';
import os from 'os';
import path from 'path';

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
];

function isWritableDirOrCreatable(dirPath) {
  try {
    if (fs.existsSync(dirPath)) {
      fs.accessSync(dirPath, fs.constants.W_OK);
      return true;
    }
    const parent = path.dirname(dirPath);
    if (fs.existsSync(parent)) {
      fs.accessSync(parent, fs.constants.W_OK);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function getPersistentStorageRoot() {
  const explicit = (process.env.CREATEBIO_STORAGE_ROOT || '').trim();
  if (explicit) {
    return path.resolve(explicit);
  }
  const repoRoot = path.resolve(process.cwd());
  const siblingStorage = path.resolve(repoRoot, '..', 'createbio-storage');
  const homeDir = os.homedir();
  const homeStorage =
    homeDir && homeDir !== '/' && !homeDir.startsWith(repoRoot + path.sep)
      ? path.join(homeDir, 'createbio-storage')
      : '';

  if (homeStorage && fs.existsSync(homeStorage) && isWritableDirOrCreatable(homeStorage)) {
    return homeStorage;
  }
  if (fs.existsSync(siblingStorage) && isWritableDirOrCreatable(siblingStorage)) {
    return siblingStorage;
  }
  if (homeStorage && isWritableDirOrCreatable(homeStorage)) {
    return homeStorage;
  }
  return siblingStorage;
}

export function isPathOutsideGitRepo(targetPath, repoRoot = process.cwd()) {
  const resolved = path.resolve(targetPath);
  const resolvedRepo = path.resolve(repoRoot);
  return !resolved.startsWith(resolvedRepo + path.sep) && resolved !== resolvedRepo;
}

export function ensureCliEnvLoaded() {
  const localEnv = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(localEnv)) {
    dotenv.config({ path: localEnv, override: false });
  }

  const storageRoot = getPersistentStorageRoot();
  const candidates = [
    path.join(storageRoot, '.env'),
    path.resolve(process.cwd(), '..', 'createbio-storage', '.env'),
    os.homedir() ? path.join(os.homedir(), 'createbio-storage', '.env') : '',
  ].filter(Boolean);

  const seen = new Set();
  for (const envPath of candidates) {
    const resolved = path.resolve(envPath);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    if (fs.existsSync(resolved)) {
      dotenv.config({ path: resolved, override: false });
    }
  }
}

export function resolveSqliteDbPath() {
  const configured = (process.env.SQLITE_DB_PATH || process.env.DATABASE_PATH || '').trim();
  if (configured) {
    return path.resolve(configured);
  }
  const externalDb = path.join(getPersistentStorageRoot(), 'database', 'createbio.db');
  const legacyDb = path.resolve(process.cwd(), 'createbio.db');
  if (fs.existsSync(externalDb)) return externalDb;
  if (fs.existsSync(legacyDb)) return legacyDb;
  return externalDb;
}

export function getUploadsDir() {
  const configured = (process.env.UPLOADS_DIR || '').trim();
  const dir = configured ? path.resolve(configured) : path.join(getPersistentStorageRoot(), 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getBackupsDir() {
  const configured = (process.env.BACKUP_DIR || '').trim();
  const dir = configured ? path.resolve(configured) : path.join(getPersistentStorageRoot(), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
