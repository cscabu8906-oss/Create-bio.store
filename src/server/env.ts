import dotenv from 'dotenv';
import fs from 'fs';
import os from 'os';
import path from 'path';

let envInitialized = false;
let cachedStorageRoot: string | null = null;

function isWritableDirOrCreatable(dirPath: string): boolean {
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

export function getPersistentStorageRoot(): string {
  if (cachedStorageRoot && !process.env.CREATEBIO_STORAGE_ROOT) {
    return cachedStorageRoot;
  }

  const explicit = (process.env.CREATEBIO_STORAGE_ROOT || '').trim();
  if (explicit) {
    const resolved = path.resolve(explicit);
    cachedStorageRoot = resolved;
    return resolved;
  }

  const repoRoot = path.resolve(process.cwd());
  const siblingStorage = path.resolve(repoRoot, '..', 'createbio-storage');
  const homeDir = os.homedir();
  const homeStorage =
    homeDir && homeDir !== '/' && !homeDir.startsWith(repoRoot + path.sep)
      ? path.join(homeDir, 'createbio-storage')
      : '';

  // 1. Prefer an already-initialized external storage folder so upgrades never orphan existing files
  if (homeStorage && fs.existsSync(homeStorage) && isWritableDirOrCreatable(homeStorage)) {
    cachedStorageRoot = homeStorage;
    return homeStorage;
  }
  if (fs.existsSync(siblingStorage) && isWritableDirOrCreatable(siblingStorage)) {
    cachedStorageRoot = siblingStorage;
    return siblingStorage;
  }

  // 2. For new setups, prefer $HOME/createbio-storage when outside Git/system root (stable across release dirs),
  //    falling back to ../createbio-storage if $HOME isn't writable (e.g., restricted containers).
  if (homeStorage && isWritableDirOrCreatable(homeStorage)) {
    cachedStorageRoot = homeStorage;
    return homeStorage;
  }

  cachedStorageRoot = siblingStorage;
  return siblingStorage;
}

export function isPathOutsideGitRepo(targetPath: string): boolean {
  const resolved = path.resolve(targetPath);
  const repoRoot = path.resolve(process.cwd());
  return !resolved.startsWith(repoRoot + path.sep) && resolved !== repoRoot;
}

export function ensureEnvLoaded(): void {
  if (envInitialized) return;
  envInitialized = true;

  // 1. Load local .env if present (Hostinger Node.js panel vars still take precedence via override: false)
  const localEnv = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(localEnv)) {
    dotenv.config({ path: localEnv, override: false });
  }

  // 2. Load persistent external .env files stored OUTSIDE the GitHub deployment directory
  const storageRoot = getPersistentStorageRoot();
  const candidates = [
    path.join(storageRoot, '.env'),
    path.resolve(process.cwd(), '..', 'createbio-storage', '.env'),
    os.homedir() ? path.join(os.homedir(), 'createbio-storage', '.env') : '',
  ].filter(Boolean);

  const seen = new Set<string>();
  for (const envPath of candidates) {
    const resolved = path.resolve(envPath);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    if (fs.existsSync(resolved)) {
      dotenv.config({ path: resolved, override: false });
    }
  }
}

// Execute immediately upon module import (before db.ts, storage.ts, or gemini.ts evaluate env vars)
ensureEnvLoaded();
