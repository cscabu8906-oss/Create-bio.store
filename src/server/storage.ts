import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { dbAll, dbGet, dbRun } from './db';
import { getPersistentStorageRoot, isPathOutsideGitRepo } from './env';

export type UploadCategory = 'portrait' | 'document';

export interface StoredFileRecord {
  id: number;
  user_id: number;
  biodata_id: number | null;
  file_category: UploadCategory;
  original_name: string;
  stored_name: string;
  mime_type: string;
  byte_size: number;
  sha256: string;
  storage_rel_path: string;
  created_at: string;
}

const PORTRAIT_MAX_BYTES = 3 * 1024 * 1024;
const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

export function getUploadsBaseDir(): string {
  const configured = (process.env.UPLOADS_DIR || '').trim();
  const baseDir = configured
    ? path.resolve(configured)
    : path.join(getPersistentStorageRoot(), 'uploads');
  fs.mkdirSync(baseDir, { recursive: true });
  return baseDir;
}

export function isUploadsOutsideGitRepo(): boolean {
  return isPathOutsideGitRepo(getUploadsBaseDir());
}

function sanitizeOriginalFilename(name: string): string {
  const base = path.basename(String(name || 'upload')).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'upload';
}

function detectMimeByMagicBytes(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: '.png' };
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: '.webp' };
  }

  // PDF: %PDF-
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mime: 'application/pdf', ext: '.pdf' };
  }

  return null;
}

export function resolveUploadPathSafely(relPath: string): string {
  const baseDir = getUploadsBaseDir();
  const normalized = path.normalize(String(relPath || '')).replace(/^(\.\.(\/|\\|$))+/, '');
  const resolved = path.resolve(baseDir, normalized);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid file storage path.');
  }
  return resolved;
}

export async function saveValidatedUserUpload(params: {
  userId: number;
  biodataId?: number | null;
  category: UploadCategory;
  originalName: string;
  declaredMime: string;
  base64Payload: string;
}): Promise<StoredFileRecord> {
  const category: UploadCategory = params.category === 'document' ? 'document' : 'portrait';
  const maxBytes = category === 'portrait' ? PORTRAIT_MAX_BYTES : DOCUMENT_MAX_BYTES;

  let rawBase64 = String(params.base64Payload || '').trim();
  const dataUrlMatch = /^data:([^;,]+)(?:;[^,]+)*;base64,(.+)$/i.exec(rawBase64);
  if (dataUrlMatch) {
    rawBase64 = dataUrlMatch[2];
  }

  if (!rawBase64) {
    throw new Error('Uploaded file payload is empty.');
  }

  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0) {
    throw new Error('Uploaded file could not be decoded.');
  }
  if (buffer.length > maxBytes) {
    throw new Error(
      `File exceeds the maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`
    );
  }

  const detected = detectMimeByMagicBytes(buffer);
  if (!detected) {
    throw new Error('Unsupported or invalid file content. Only valid JPG, PNG, WebP, or PDF files are accepted.');
  }

  if (category === 'portrait' && detected.mime === 'application/pdf') {
    throw new Error('Portrait photos must be JPG, PNG, or WebP images.');
  }

  const allowedDeclared =
    category === 'portrait'
      ? ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
      : ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];

  const cleanDeclared = String(params.declaredMime || '').toLowerCase().trim();
  if (cleanDeclared && !allowedDeclared.includes(cleanDeclared)) {
    throw new Error('Declared file type is not permitted.');
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const safeOriginal = sanitizeOriginalFilename(params.originalName);

  // Deduplicate identical PDF documents for the same user if already saved and present on disk
  if (category === 'document') {
    const existingDoc = await dbGet<StoredFileRecord>(
      `SELECT * FROM user_files WHERE user_id = ? AND file_category = 'document' AND sha256 = ? ORDER BY id DESC LIMIT 1`,
      [params.userId, sha256]
    );
    if (existingDoc) {
      try {
        const existingAbs = resolveUploadPathSafely(existingDoc.storage_rel_path);
        if (fs.existsSync(existingAbs)) {
          if (params.biodataId && !existingDoc.biodata_id) {
            await dbRun('UPDATE user_files SET biodata_id = ? WHERE id = ?', [
              Number(params.biodataId),
              existingDoc.id,
            ]);
          }
          return existingDoc;
        }
      } catch {
        // Proceed with fresh write if existing path failed validation
      }
    }
  }

  const baseDir = getUploadsBaseDir();
  const userDirRel = path.join('users', String(params.userId));
  const userDirAbs = path.resolve(baseDir, userDirRel);
  if (!userDirAbs.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid storage target directory.');
  }
  fs.mkdirSync(userDirAbs, { recursive: true });

  const storedName = `${crypto.randomUUID()}${detected.ext}`;
  const relPath = path.join(userDirRel, storedName);
  const absPath = resolveUploadPathSafely(relPath);

  fs.writeFileSync(absPath, buffer, { mode: 0o640 });

  const inserted = await dbRun(
    `INSERT INTO user_files (
      user_id, biodata_id, file_category, original_name, stored_name,
      mime_type, byte_size, sha256, storage_rel_path
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      params.userId,
      params.biodataId ? Number(params.biodataId) : null,
      category,
      safeOriginal,
      storedName,
      detected.mime,
      buffer.length,
      sha256,
      relPath.replace(/\\/g, '/'),
    ]
  );

  const record = await dbGet<StoredFileRecord>('SELECT * FROM user_files WHERE id = ?', [
    inserted.lastInsertId,
  ]);
  if (!record) {
    throw new Error('Failed to record uploaded file metadata.');
  }
  return record;
}

export async function listUserFiles(userId: number): Promise<StoredFileRecord[]> {
  return dbAll<StoredFileRecord>(
    'SELECT * FROM user_files WHERE user_id = ? ORDER BY id DESC LIMIT 100',
    [userId]
  );
}

export async function getUserFileById(fileId: number): Promise<StoredFileRecord | undefined> {
  return dbGet<StoredFileRecord>('SELECT * FROM user_files WHERE id = ?', [fileId]);
}

export async function deleteUserFile(fileId: number, userId: number): Promise<boolean> {
  const row = await dbGet<StoredFileRecord>(
    'SELECT * FROM user_files WHERE id = ? AND user_id = ?',
    [fileId, userId]
  );
  if (!row) return false;

  try {
    const absPath = resolveUploadPathSafely(row.storage_rel_path);
    if (fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
    }
  } catch {
    // Proceed cleanly if file already removed on disk
  }

  await dbRun('DELETE FROM user_files WHERE id = ? AND user_id = ?', [fileId, userId]);
  return true;
}

export function getUploadsDiskStats(): {
  uploadsDir: string;
  outsideGitRepo: boolean;
  fileCount: number;
  totalBytes: number;
} {
  const uploadsDir = getUploadsBaseDir();
  let fileCount = 0;
  let totalBytes = 0;

  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        fileCount += 1;
        totalBytes += fs.statSync(full).size;
      }
    }
  };
  walk(uploadsDir);

  return {
    uploadsDir,
    outsideGitRepo: isUploadsOutsideGitRepo(),
    fileCount,
    totalBytes,
  };
}
