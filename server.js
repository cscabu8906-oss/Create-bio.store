// src/server/env.ts
import dotenv from "dotenv";
import fs from "fs";
import os from "os";
import path from "path";
var envInitialized = false;
var cachedStorageRoot = null;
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
function getPersistentStorageRoot() {
  if (cachedStorageRoot && !process.env.CREATEBIO_STORAGE_ROOT) {
    return cachedStorageRoot;
  }
  const explicit = (process.env.CREATEBIO_STORAGE_ROOT || "").trim();
  if (explicit) {
    const resolved = path.resolve(explicit);
    cachedStorageRoot = resolved;
    return resolved;
  }
  const repoRoot = path.resolve(process.cwd());
  const siblingStorage = path.resolve(repoRoot, "..", "createbio-storage");
  const homeDir = os.homedir();
  const homeStorage = homeDir && homeDir !== "/" && !homeDir.startsWith(repoRoot + path.sep) ? path.join(homeDir, "createbio-storage") : "";
  if (homeStorage && fs.existsSync(homeStorage) && isWritableDirOrCreatable(homeStorage)) {
    cachedStorageRoot = homeStorage;
    return homeStorage;
  }
  if (fs.existsSync(siblingStorage) && isWritableDirOrCreatable(siblingStorage)) {
    cachedStorageRoot = siblingStorage;
    return siblingStorage;
  }
  if (homeStorage && isWritableDirOrCreatable(homeStorage)) {
    cachedStorageRoot = homeStorage;
    return homeStorage;
  }
  cachedStorageRoot = siblingStorage;
  return siblingStorage;
}
function isPathOutsideGitRepo(targetPath) {
  const resolved = path.resolve(targetPath);
  const repoRoot = path.resolve(process.cwd());
  return !resolved.startsWith(repoRoot + path.sep) && resolved !== repoRoot;
}
function ensureEnvLoaded() {
  if (envInitialized) return;
  envInitialized = true;
  const localEnv = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(localEnv)) {
    dotenv.config({ path: localEnv, override: false });
  }
  const storageRoot = getPersistentStorageRoot();
  const candidates = [
    path.join(storageRoot, ".env"),
    path.resolve(process.cwd(), "..", "createbio-storage", ".env"),
    os.homedir() ? path.join(os.homedir(), "createbio-storage", ".env") : ""
  ].filter(Boolean);
  const seen = /* @__PURE__ */ new Set();
  for (const envPath of candidates) {
    const resolved = path.resolve(envPath);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    if (fs.existsSync(resolved)) {
      dotenv.config({ path: resolved, override: false });
    }
  }
}
ensureEnvLoaded();

// server.ts
import cookieParser from "cookie-parser";
import express2 from "express";
import fs6 from "fs";
import path6 from "path";

// src/server/backup.ts
import crypto2 from "crypto";
import fs4 from "fs";
import path4 from "path";
import zlib from "zlib";

// src/server/db.ts
import Database from "better-sqlite3";
import fs2 from "fs";
import mysql from "mysql2/promise";
import path2 from "path";

// src/data/templates.ts
var BIODATA_TEMPLATES = [
  {
    id: "tpl-01",
    slug: "classic-gold",
    name: "Classic Gold",
    category: "Traditional",
    tier: "free",
    layout: "classic-framed",
    motif: "gold-filigree",
    description: "Timeless ivory parchment framed with double burnished gold borders and balanced serif typography.",
    primaryColor: "#7A5415",
    accentColor: "#C59B43",
    backgroundColor: "#FFFDF8",
    surfaceColor: "#FBF5E8",
    textColor: "#2B2113",
    mutedColor: "#6E5B40",
    fontHeading: "cormorant",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-02",
    slug: "royal-wedding",
    name: "Royal Wedding",
    category: "Royal",
    tier: "premium",
    layout: "royal-arch",
    motif: "gold-filigree",
    description: "Regal scalloped arch header in deep wine and antique gold crafted for heirloom family presentations.",
    primaryColor: "#650624",
    accentColor: "#C99B3B",
    backgroundColor: "#FFFDFB",
    surfaceColor: "#F9EEF1",
    textColor: "#260812",
    mutedColor: "#6E4652",
    fontHeading: "playfair",
    fontBody: "serif",
    isActive: true
  },
  {
    id: "tpl-03",
    slug: "elegant-burgundy",
    name: "Elegant Burgundy",
    category: "Modern",
    tier: "free",
    layout: "two-column-sidebar",
    motif: "minimal-rule",
    description: "Signature CreateBio burgundy editorial layout with a structured left portrait column and crisp detail rows.",
    primaryColor: "#A30D3B",
    accentColor: "#B88A36",
    backgroundColor: "#FFFFFF",
    surfaceColor: "#FDF4F6",
    textColor: "#1E1619",
    mutedColor: "#6B545B",
    fontHeading: "cormorant",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-04",
    slug: "minimal-white",
    name: "Minimal White",
    category: "Minimalist",
    tier: "free",
    layout: "minimal-clean",
    motif: "none",
    description: "Pure architectural white canvas with hairline dividers, generous breathing room, and understated elegance.",
    primaryColor: "#1F2937",
    accentColor: "#9CA3AF",
    backgroundColor: "#FFFFFF",
    surfaceColor: "#F9FAFB",
    textColor: "#111827",
    mutedColor: "#6B7280",
    fontHeading: "jakarta",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-05",
    slug: "modern-professional",
    name: "Modern Professional",
    category: "Modern",
    tier: "free",
    layout: "modern-resume",
    motif: "minimal-rule",
    description: "Clean executive-inspired two-column profile highlighting career milestones alongside family background.",
    primaryColor: "#1E293B",
    accentColor: "#A30D3B",
    backgroundColor: "#FFFFFF",
    surfaceColor: "#F4F6F9",
    textColor: "#0F172A",
    mutedColor: "#475569",
    fontHeading: "jakarta",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-06",
    slug: "traditional-hindu",
    name: "Traditional Hindu",
    category: "Cultural",
    tier: "free",
    layout: "classic-framed",
    motif: "gold-filigree",
    description: "Warm saffron-vermilion and cream stationery frame with optional user-chosen auspicious greeting line.",
    primaryColor: "#9A3412",
    accentColor: "#D97706",
    backgroundColor: "#FFFBF5",
    surfaceColor: "#FEF3E2",
    textColor: "#2E180B",
    mutedColor: "#7C4D30",
    fontHeading: "playfair",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-07",
    slug: "muslim-marriage-biodata",
    name: "Muslim Marriage Biodata",
    category: "Cultural",
    tier: "free",
    layout: "royal-arch",
    motif: "geometric-lattice",
    description: "Graceful emerald and brushed gold geometric lattice border with optional user-selected header greeting.",
    primaryColor: "#065F46",
    accentColor: "#B88A36",
    backgroundColor: "#FBFEFC",
    surfaceColor: "#ECFDF5",
    textColor: "#0D2920",
    mutedColor: "#3B6656",
    fontHeading: "cormorant",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-08",
    slug: "bengali-marriage-biodata",
    name: "Bengali Marriage Biodata",
    category: "Cultural",
    tier: "premium",
    layout: "classic-framed",
    motif: "alpana-heritage",
    description: "Inspired by traditional Bengali alpana border art in sindoor crimson and ivory, crafted for Bengali & English scripts.",
    primaryColor: "#9B112B",
    accentColor: "#C59B43",
    backgroundColor: "#FFFDF9",
    surfaceColor: "#FDF1F3",
    textColor: "#260B11",
    mutedColor: "#70444D",
    fontHeading: "playfair",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-09",
    slug: "floral-pink",
    name: "Floral Pink",
    category: "Floral",
    tier: "free",
    layout: "floral-corner",
    motif: "floral-vine",
    description: "Soft rose-blush border accents with delicate botanical corner illustrations and gentle serif headings.",
    primaryColor: "#9D174D",
    accentColor: "#DB2777",
    backgroundColor: "#FFFDFD",
    surfaceColor: "#FDF2F8",
    textColor: "#2E1020",
    mutedColor: "#7A4862",
    fontHeading: "cormorant",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-10",
    slug: "luxury-gold-border",
    name: "Luxury Gold Border",
    category: "Royal",
    tier: "premium",
    layout: "classic-framed",
    motif: "gold-filigree",
    description: "Ornate metallic gold-toned corner filigree on heavy warm cotton ivory for formal print distribution.",
    primaryColor: "#785616",
    accentColor: "#D4AF37",
    backgroundColor: "#FFFEFA",
    surfaceColor: "#FBF6E6",
    textColor: "#241B0A",
    mutedColor: "#695632",
    fontHeading: "playfair",
    fontBody: "serif",
    isActive: true
  },
  {
    id: "tpl-11",
    slug: "modern-blue",
    name: "Modern Blue",
    category: "Modern",
    tier: "free",
    layout: "two-column-sidebar",
    motif: "minimal-rule",
    description: "Deep sapphire navy sidebar with refined silver accents for contemporary international profiles.",
    primaryColor: "#1E3A8A",
    accentColor: "#3B82F6",
    backgroundColor: "#FFFFFF",
    surfaceColor: "#EFF6FF",
    textColor: "#0F172A",
    mutedColor: "#475569",
    fontHeading: "jakarta",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-12",
    slug: "simple-traditional",
    name: "Simple Traditional",
    category: "Traditional",
    tier: "free",
    layout: "editorial-centered",
    motif: "minimal-rule",
    description: "Straightforward, high-legibility traditional format favored by families who value clarity first.",
    primaryColor: "#5C162E",
    accentColor: "#9F6B2E",
    backgroundColor: "#FFFFFF",
    surfaceColor: "#FAF7F5",
    textColor: "#1F1A1C",
    mutedColor: "#5E5054",
    fontHeading: "cormorant",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-13",
    slug: "elegant-green",
    name: "Elegant Green",
    category: "Floral",
    tier: "premium",
    layout: "floral-corner",
    motif: "floral-vine",
    description: "Botanical sage and deep forest green accents framed with delicate leaf motifs on crisp alabaster.",
    primaryColor: "#14532D",
    accentColor: "#B88A36",
    backgroundColor: "#FCFDFC",
    surfaceColor: "#F0FDF4",
    textColor: "#102418",
    mutedColor: "#466350",
    fontHeading: "cormorant",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-14",
    slug: "premium-black-and-gold",
    name: "Premium Black and Gold",
    category: "Royal",
    tier: "premium",
    layout: "dark-luxury",
    motif: "gold-filigree",
    description: "Dramatic obsidian header and champagne gold foil framing for a distinctive contemporary luxury folio.",
    primaryColor: "#D4AF37",
    accentColor: "#F3E5AB",
    backgroundColor: "#141214",
    surfaceColor: "#1F1B1E",
    textColor: "#F9F5EB",
    mutedColor: "#C5B9A5",
    fontHeading: "playfair",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-15",
    slug: "indian-traditional",
    name: "Indian Traditional",
    category: "Traditional",
    tier: "premium",
    layout: "royal-arch",
    motif: "alpana-heritage",
    description: "Warm maroon and sandalwood palette with celebratory arched crest suitable across Indian regions.",
    primaryColor: "#7C1D2E",
    accentColor: "#D97706",
    backgroundColor: "#FFFDF7",
    surfaceColor: "#FDF3EC",
    textColor: "#291216",
    mutedColor: "#6D484F",
    fontHeading: "playfair",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-16",
    slug: "minimalist-modern",
    name: "Minimalist Modern",
    category: "Minimalist",
    tier: "free",
    layout: "minimal-clean",
    motif: "minimal-rule",
    description: "Swiss-inspired grid alignment with subtle warm stone accents and zero visual clutter.",
    primaryColor: "#292524",
    accentColor: "#A8A29E",
    backgroundColor: "#FAFAF9",
    surfaceColor: "#F5F5F4",
    textColor: "#1C1917",
    mutedColor: "#57534E",
    fontHeading: "jakarta",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-17",
    slug: "royal-maroon",
    name: "Royal Maroon",
    category: "Royal",
    tier: "premium",
    layout: "two-column-sidebar",
    motif: "gold-filigree",
    description: "Velvet maroon sidebar paired with an antique gold vertical border and formal family hierarchy.",
    primaryColor: "#6B0F2B",
    accentColor: "#D4AF37",
    backgroundColor: "#FFFDFB",
    surfaceColor: "#6B0F2B",
    textColor: "#240C14",
    mutedColor: "#684550",
    fontHeading: "cormorant",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-18",
    slug: "floral-cream",
    name: "Floral Cream",
    category: "Floral",
    tier: "free",
    layout: "floral-corner",
    motif: "floral-vine",
    description: "Warm champagne cream paper with terracotta-rose botanical corners and soft editorial typography.",
    primaryColor: "#881337",
    accentColor: "#BE123C",
    backgroundColor: "#FDF9F3",
    surfaceColor: "#F9EFE4",
    textColor: "#2C1B1E",
    mutedColor: "#755359",
    fontHeading: "cormorant",
    fontBody: "serif",
    isActive: true
  },
  {
    id: "tpl-19",
    slug: "professional-resume-style",
    name: "Professional Resume Style",
    category: "Modern",
    tier: "premium",
    layout: "modern-resume",
    motif: "none",
    description: "Crisp single-page dossier layout emphasizing education, career trajectory, and personal values.",
    primaryColor: "#3730A3",
    accentColor: "#6366F1",
    backgroundColor: "#FFFFFF",
    surfaceColor: "#F5F7FF",
    textColor: "#111827",
    mutedColor: "#4B5563",
    fontHeading: "jakarta",
    fontBody: "jakarta",
    isActive: true
  },
  {
    id: "tpl-20",
    slug: "luxury-wedding-style",
    name: "Luxury Wedding Style",
    category: "Royal",
    tier: "premium",
    layout: "editorial-centered",
    motif: "gold-filigree",
    description: "Bespoke ceremonial stationery presentation with centered monogram crest, fine rules, and heirloom margins.",
    primaryColor: "#831843",
    accentColor: "#C59B43",
    backgroundColor: "#FFFDF9",
    surfaceColor: "#FAF2F5",
    textColor: "#290D18",
    mutedColor: "#714959",
    fontHeading: "playfair",
    fontBody: "serif",
    isActive: true
  }
];

// src/server/db.ts
var mysqlHost = (process.env.MYSQL_HOST || process.env.DB_HOST || "").trim();
var mysqlPort = Number(process.env.MYSQL_PORT || process.env.DB_PORT || 3306);
var mysqlDatabase = (process.env.MYSQL_DATABASE || process.env.DB_NAME || "").trim();
var mysqlUser = (process.env.MYSQL_USER || process.env.DB_USER || "").trim();
var mysqlPassword = process.env.MYSQL_PASSWORD ?? process.env.DB_PASSWORD ?? "";
var mysqlSsl = String(process.env.MYSQL_SSL || "false").toLowerCase() === "true";
var forceMysql = (process.env.DB_ENGINE || "").trim().toLowerCase() === "mysql";
var useMysql = Boolean(mysqlHost && mysqlDatabase && mysqlUser) || forceMysql;
var sqliteDb = null;
var sqliteDbPath = "";
var mysqlPool = null;
function ensureSqlite() {
  if (!sqliteDb) {
    const configuredDbPath = (process.env.SQLITE_DB_PATH || process.env.DATABASE_PATH || "").trim();
    if (configuredDbPath) {
      sqliteDbPath = path2.resolve(configuredDbPath);
    } else {
      const externalDbPath = path2.join(getPersistentStorageRoot(), "database", "createbio.db");
      const legacyRepoDbPath = path2.resolve(process.cwd(), "createbio.db");
      if (fs2.existsSync(externalDbPath)) {
        sqliteDbPath = externalDbPath;
      } else if (fs2.existsSync(legacyRepoDbPath)) {
        sqliteDbPath = legacyRepoDbPath;
      } else {
        sqliteDbPath = externalDbPath;
      }
    }
    fs2.mkdirSync(path2.dirname(sqliteDbPath), { recursive: true });
    sqliteDb = new Database(sqliteDbPath);
    sqliteDb.pragma("journal_mode = WAL");
    sqliteDb.pragma("foreign_keys = ON");
  }
  return sqliteDb;
}
function ensureMysqlPool() {
  if (!mysqlPool) {
    if (!mysqlHost || !mysqlDatabase || !mysqlUser) {
      throw new Error(
        "MySQL configuration incomplete: set MYSQL_HOST, MYSQL_DATABASE, MYSQL_USER, and MYSQL_PASSWORD."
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
      charset: "utf8mb4",
      timezone: "Z",
      ...mysqlSsl ? { ssl: { rejectUnauthorized: true } } : {}
    });
  }
  return mysqlPool;
}
function isMysqlEngine() {
  return useMysql;
}
function isDbOutsideGitRepo() {
  if (useMysql) return true;
  ensureSqlite();
  return isPathOutsideGitRepo(sqliteDbPath);
}
function getDbLocation() {
  if (useMysql) {
    return `mysql://${mysqlUser}@${mysqlHost}:${mysqlPort}/${mysqlDatabase}`;
  }
  ensureSqlite();
  return sqliteDbPath;
}
function getSqliteInstance() {
  return useMysql ? null : ensureSqlite();
}
function nowSql() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 19).replace("T", " ");
}
function todaySql() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}
function normalizeBindParams(params) {
  return params.map((p) => p === void 0 ? null : p);
}
async function dbGet(sql, params = []) {
  const safeParams = normalizeBindParams(params);
  if (useMysql) {
    const pool = ensureMysqlPool();
    const [rows] = await pool.execute(sql, safeParams);
    return rows[0] ?? void 0;
  }
  const db = ensureSqlite();
  return db.prepare(sql).get(...safeParams);
}
async function dbAll(sql, params = []) {
  const safeParams = normalizeBindParams(params);
  if (useMysql) {
    const pool = ensureMysqlPool();
    const [rows] = await pool.execute(sql, safeParams);
    return rows;
  }
  const db = ensureSqlite();
  return db.prepare(sql).all(...safeParams);
}
async function dbRun(sql, params = []) {
  const safeParams = normalizeBindParams(params);
  if (useMysql) {
    const pool = ensureMysqlPool();
    const [res] = await pool.execute(sql, safeParams);
    return {
      lastInsertId: Number(res.insertId || 0),
      changes: Number(res.affectedRows || 0)
    };
  }
  const db = ensureSqlite();
  const info = db.prepare(sql).run(...safeParams);
  return {
    lastInsertId: Number(info.lastInsertRowid || 0),
    changes: Number(info.changes || 0)
  };
}
async function upsertSetting(key, value) {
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
async function insertIgnoreSetting(key, value) {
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
async function initMysqlTables() {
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
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  ];
  for (const ddl of ddlStatements) {
    await pool.query(ddl);
  }
}
function initSqliteTables() {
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
async function ensureAdminTwoFactorColumns() {
  if (useMysql) {
    const existingRows = await dbAll(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'admin_users'`,
      [mysqlDatabase]
    );
    const cols = new Set(existingRows.map((r) => r.COLUMN_NAME.toLowerCase()));
    if (!cols.has("totp_secret")) {
      await dbRun("ALTER TABLE admin_users ADD COLUMN totp_secret VARCHAR(128) NULL DEFAULT NULL AFTER role");
    }
    if (!cols.has("totp_enabled")) {
      await dbRun("ALTER TABLE admin_users ADD COLUMN totp_enabled TINYINT(1) NOT NULL DEFAULT 0 AFTER totp_secret");
    }
    if (!cols.has("totp_backup_codes")) {
      await dbRun("ALTER TABLE admin_users ADD COLUMN totp_backup_codes TEXT NULL AFTER totp_enabled");
    }
  } else {
    const db = ensureSqlite();
    const info = db.pragma("table_info(admin_users)");
    const cols = new Set(info.map((c) => c.name.toLowerCase()));
    if (!cols.has("totp_secret")) {
      db.exec("ALTER TABLE admin_users ADD COLUMN totp_secret TEXT");
    }
    if (!cols.has("totp_enabled")) {
      db.exec("ALTER TABLE admin_users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0");
    }
    if (!cols.has("totp_backup_codes")) {
      db.exec("ALTER TABLE admin_users ADD COLUMN totp_backup_codes TEXT");
    }
  }
}
async function initDatabase() {
  if (useMysql) {
    await initMysqlTables();
  } else {
    initSqliteTables();
  }
  await ensureAdminTwoFactorColumns();
  const tplCount = await dbGet("SELECT COUNT(*) as c FROM templates");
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
          item.isActive ? 1 : 0
        ]
      );
    }
  }
  const defaultSettings = {
    site_name: "CreateBio",
    site_domain: "https://createbio.store",
    tagline: "Your Story. Your Biodata. Beautifully Created.",
    hero_headline: "Your Story. Your Biodata. Beautifully Created.",
    hero_subheadline: "Compose culturally respectful, print-ready A4 personal, career, and family biodatas in English, Bengali, or Hindi with curated templates and an AI writing assistant.",
    currency: "INR",
    currency_symbol: "\u20B9",
    free_price: "0",
    premium_monthly_price: "299",
    premium_lifetime_price: "799",
    free_ai_limit: "5",
    premium_ai_limit: "100",
    free_max_biodatas: "2",
    premium_max_biodatas: "25",
    adsense_global_enabled: "0",
    adsense_publisher_id: "",
    ga_enabled: "1",
    ga_measurement_id: process.env.GA_MEASUREMENT_ID || "G-QZXZEYDCM3",
    gsc_verification_code: process.env.GSC_VERIFICATION_CODE || "EJFxlagt7XP9E0DbvBeJtDR5T-KKZmH9sT3pdAImmoQ",
    gsc_html_file_token: process.env.GSC_HTML_FILE_TOKEN || "",
    razorpay_mode: "test",
    support_email: "support@createbio.store",
    whatsapp_enabled: "1",
    whatsapp_number: (process.env.SUPPORT_WHATSAPP_NUMBER || "").replace(/\D/g, ""),
    whatsapp_message: "Hi CreateBio Support, I need help with my biodata."
  };
  for (const [k, v] of Object.entries(defaultSettings)) {
    await insertIgnoreSetting(k, v);
  }
  const existingGaRow = await dbGet(
    "SELECT setting_value FROM website_settings WHERE setting_key = 'ga_measurement_id'"
  );
  if (existingGaRow && existingGaRow.setting_value.trim() === "") {
    await upsertSetting("ga_measurement_id", defaultSettings.ga_measurement_id);
    await upsertSetting("ga_enabled", "1");
  }
  const existingGscRow = await dbGet(
    "SELECT setting_value FROM website_settings WHERE setting_key = 'gsc_verification_code'"
  );
  if (existingGscRow && existingGscRow.setting_value.trim() === "") {
    await upsertSetting("gsc_verification_code", defaultSettings.gsc_verification_code);
  }
  const faqCount = await dbGet("SELECT COUNT(*) as c FROM faqs");
  if (!faqCount || faqCount.c === 0) {
    const seedFaqs = [
      [
        "Do I need an account to explore templates or try the biodata builder?",
        "No. You can explore all 20 templates, build your biodata in the live editor, and preview your A4 layout without signing up. Creating a free account lets you save profiles to your private dashboard and return anytime.",
        "Getting Started",
        1
      ],
      [
        "Does the AI Biodata Writer invent or exaggerate personal details?",
        "Never. Our server-side Gemini AI assistant strictly uses only the facts you enter in the form. It polishes grammar, tone, and phrasing\u2014and always shows you a draft you can edit or regenerate before applying.",
        "AI Assistant",
        2
      ],
      [
        "Are Bengali and Hindi scripts supported in the A4 PDF download?",
        "Yes. CreateBio loads dedicated Noto Sans Bengali and Noto Sans Devanagari fonts so Bengali and Hindi biodatas render cleanly without broken ligatures in both live preview and PDF export.",
        "Languages & PDF",
        3
      ],
      [
        "Is my family and contact information kept private?",
        "Yes. Your biodatas are private to your authenticated account, never exposed on public URLs, and only sent to the AI assistant when you explicitly opt in. You can delete any profile or your entire account permanently at any time.",
        "Privacy & Security",
        4
      ],
      [
        "How does Razorpay billing work for Premium plans?",
        "Payments are verified server-side using Razorpay HMAC-SHA256 signature validation. While merchant credentials are being finalized, checkout operates in Test Mode so no real funds are charged.",
        "Billing & Plans",
        5
      ],
      [
        "Can I deploy CreateBio on Hostinger shared hosting?",
        "Yes. The repository includes a complete Hostinger deployment package with the PHP 8.2+ REST API, MySQL schema, Apache .htaccess rules, automated encrypted backups, and step-by-step setup documentation.",
        "Hosting",
        6
      ]
    ];
    for (const [q, a, c, o] of seedFaqs) {
      await dbRun(
        "INSERT INTO faqs (question, answer, category, sort_order) VALUES (?, ?, ?, ?)",
        [q, a, c, o]
      );
    }
  }
  const adCount = await dbGet("SELECT COUNT(*) as c FROM ad_placements");
  if (!adCount || adCount.c === 0) {
    await dbRun(
      "INSERT INTO ad_placements (slot_key, slot_name, ad_client, ad_slot_id, is_enabled) VALUES (?, ?, ?, ?, ?)",
      ["templates_banner", "Template Gallery Bottom Banner", "", "", 0]
    );
    await dbRun(
      "INSERT INTO ad_placements (slot_key, slot_name, ad_client, ad_slot_id, is_enabled) VALUES (?, ?, ?, ?, ?)",
      ["faq_sidebar", "FAQ Page Footer Banner", "", "", 0]
    );
    await dbRun(
      "INSERT INTO ad_placements (slot_key, slot_name, ad_client, ad_slot_id, is_enabled) VALUES (?, ?, ?, ?, ?)",
      ["builder_below", "Builder Below Workspace Banner", "", "", 0]
    );
  }
}
async function getSettingsMap() {
  const rows = await dbAll(
    "SELECT setting_key, setting_value FROM website_settings"
  );
  const map = {};
  for (const row of rows) {
    map[row.setting_key] = row.setting_value;
  }
  return map;
}
async function logUserActivity(userId, actorType, action, details, ipAddress = "") {
  try {
    await dbRun(
      "INSERT INTO user_activity_logs (user_id, actor_type, action, details, ip_address) VALUES (?, ?, ?, ?, ?)",
      [userId, actorType, action.slice(0, 80), details.slice(0, 1e3), ipAddress.slice(0, 80)]
    );
  } catch {
  }
}
var ALL_DATA_TABLES = [
  "users",
  "admin_users",
  "sessions",
  "password_resets",
  "templates",
  "biodata_profiles",
  "user_files",
  "user_activity_logs",
  "subscriptions",
  "payments",
  "ai_usage",
  "website_settings",
  "contact_messages",
  "faqs",
  "ad_placements",
  "backup_logs",
  "deployment_logs"
];
async function runDataIntegrityCheck() {
  const checks = [];
  let dbConnected = false;
  const counts = { users: 0, admins: 0, biodatas: 0, files: 0 };
  try {
    await dbGet("SELECT 1 as ok");
    dbConnected = true;
    checks.push({
      name: "Database Connectivity",
      ok: true,
      detail: useMysql ? "Connected to Hostinger MySQL/MariaDB" : "Connected to SQLite storage"
    });
  } catch (err) {
    checks.push({
      name: "Database Connectivity",
      ok: false,
      detail: err instanceof Error ? err.message : "Unable to reach database"
    });
  }
  const outsideGit = isDbOutsideGitRepo();
  const dbPersistent = useMysql || outsideGit;
  checks.push({
    name: "Deployment Isolation (Outside Git Repo)",
    ok: dbPersistent,
    detail: useMysql ? "Primary Hostinger MySQL is completely independent of GitHub deployments" : outsideGit ? "SQLite file is isolated outside the Git deployment folder" : "WARNING: Local SQLite file sits inside the Git deployment folder and can be overwritten on redeploy unless MYSQL_* or external SQLITE_DB_PATH is configured"
  });
  if (dbConnected) {
    try {
      const [u, a, b, f] = await Promise.all([
        dbGet("SELECT COUNT(*) as c FROM users"),
        dbGet("SELECT COUNT(*) as c FROM admin_users"),
        dbGet("SELECT COUNT(*) as c FROM biodata_profiles"),
        dbGet("SELECT COUNT(*) as c FROM user_files")
      ]);
      counts.users = Number(u?.c || 0);
      counts.admins = Number(a?.c || 0);
      counts.biodatas = Number(b?.c || 0);
      counts.files = Number(f?.c || 0);
      checks.push({
        name: "Core Tables & Row Counts",
        ok: true,
        detail: `${counts.users} users, ${counts.admins} admins, ${counts.biodatas} biodatas, ${counts.files} uploaded files`
      });
    } catch (err) {
      checks.push({
        name: "Core Tables & Row Counts",
        ok: false,
        detail: err instanceof Error ? err.message : "Missing core tables"
      });
    }
    if (!useMysql) {
      try {
        const db = ensureSqlite();
        const integrity = db.pragma("integrity_check", { simple: true });
        const fkIssues = db.pragma("foreign_key_check");
        checks.push({
          name: "SQLite B-Tree & Foreign Key Integrity",
          ok: integrity === "ok" && fkIssues.length === 0,
          detail: integrity === "ok" && fkIssues.length === 0 ? "SQLite integrity_check=ok, 0 foreign key violations" : `integrity=${String(integrity)}, fk_violations=${fkIssues.length}`
        });
      } catch (err) {
        checks.push({
          name: "SQLite B-Tree & Foreign Key Integrity",
          ok: false,
          detail: err instanceof Error ? err.message : "SQLite pragma check failed"
        });
      }
    } else {
      try {
        const orphanBio = await dbGet(
          "SELECT COUNT(*) as c FROM biodata_profiles bp LEFT JOIN users u ON u.id = bp.user_id WHERE u.id IS NULL"
        );
        const orphanFiles = await dbGet(
          "SELECT COUNT(*) as c FROM user_files uf LEFT JOIN users u ON u.id = uf.user_id WHERE u.id IS NULL"
        );
        const orphanTotal = Number(orphanBio?.c || 0) + Number(orphanFiles?.c || 0);
        checks.push({
          name: "Relational Referential Integrity",
          ok: orphanTotal === 0,
          detail: orphanTotal === 0 ? "Zero orphaned biodata or file records detected" : `Detected ${orphanTotal} orphaned child record(s)`
        });
      } catch (err) {
        checks.push({
          name: "Relational Referential Integrity",
          ok: false,
          detail: err instanceof Error ? err.message : "Referential check failed"
        });
      }
    }
  }
  const hasFatal = !dbConnected || checks.some((c) => !c.ok && c.name !== "Deployment Isolation (Outside Git Repo)");
  const status = hasFatal ? "failed" : !dbPersistent || checks.some((c) => !c.ok) ? "warning" : "ok";
  return {
    status,
    dbConnected,
    dbEngine: useMysql ? "mysql" : "sqlite",
    dbPersistent,
    dbOutsideGit: outsideGit,
    counts,
    checks,
    checkedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function recordDeploymentEvent() {
  try {
    const report = await runDataIntegrityCheck();
    const gitCommit = (process.env.GITHUB_SHA || process.env.GIT_COMMIT || process.env.COMMIT_SHA || "").trim().slice(0, 64);
    const appVersion = (process.env.npm_package_version || "1.0.0").slice(0, 40);
    const nodeEnv = (process.env.NODE_ENV || "development").slice(0, 30);
    const safeLoc = useMysql ? getDbLocation().replace(/:[^@]*@/, ":***@") : path2.basename(getDbLocation());
    if (!useMysql) {
      console.warn(
        `[CreateBio Storage Notice] Active database engine is SQLite (${getDbLocation()}). For permanent Hostinger production storage across GitHub syncs, configure MYSQL_HOST, MYSQL_DATABASE, MYSQL_USER, and MYSQL_PASSWORD in Hostinger hPanel or ${getPersistentStorageRoot()}/.env.`
      );
    }
    const latest = await dbGet(
      "SELECT * FROM deployment_logs ORDER BY id DESC LIMIT 1"
    );
    if (latest) {
      const ageMs = Date.now() - new Date(latest.created_at).getTime();
      if (Number.isFinite(ageMs) && ageMs < 12e4 && latest.git_commit === gitCommit && latest.db_engine === report.dbEngine) {
        return;
      }
    }
    const notes = report.dbPersistent ? "Non-destructive startup complete; existing records and uploads preserved." : "Started in local SQLite fallback inside repository; configure Hostinger MySQL for permanent persistence.";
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
        notes
      ]
    );
  } catch {
  }
}
async function getAllTableSnapshots() {
  const snapshot = {};
  for (const table of ALL_DATA_TABLES) {
    snapshot[table] = await dbAll(`SELECT * FROM ${table}`);
  }
  return snapshot;
}
async function getDatabaseRuntimeInfo() {
  const tables = {};
  for (const table of ALL_DATA_TABLES) {
    const row = await dbGet(`SELECT COUNT(*) as c FROM ${table}`);
    tables[table] = Number(row?.c || 0);
  }
  let dbSizeBytes = 0;
  if (useMysql) {
    const sizeRow = await dbGet(
      `SELECT COALESCE(SUM(data_length + index_length), 0) as sz
       FROM information_schema.TABLES WHERE table_schema = ?`,
      [mysqlDatabase]
    );
    dbSizeBytes = Number(sizeRow?.sz || 0);
  } else {
    ensureSqlite();
    for (const suffix of ["", "-wal", "-shm"]) {
      const p = `${sqliteDbPath}${suffix}`;
      if (fs2.existsSync(p)) {
        dbSizeBytes += fs2.statSync(p).size;
      }
    }
  }
  return {
    engine: useMysql ? "mysql" : "sqlite",
    location: getDbLocation(),
    tables,
    dbSizeBytes
  };
}

// src/server/storage.ts
import crypto from "crypto";
import fs3 from "fs";
import path3 from "path";
var PORTRAIT_MAX_BYTES = 3 * 1024 * 1024;
var DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
function getUploadsBaseDir() {
  const configured = (process.env.UPLOADS_DIR || "").trim();
  const baseDir = configured ? path3.resolve(configured) : path3.join(getPersistentStorageRoot(), "uploads");
  fs3.mkdirSync(baseDir, { recursive: true });
  return baseDir;
}
function isUploadsOutsideGitRepo() {
  return isPathOutsideGitRepo(getUploadsBaseDir());
}
function sanitizeOriginalFilename(name) {
  const base = path3.basename(String(name || "upload")).replace(/[^a-zA-Z0-9._-]/g, "_");
  return base.slice(0, 120) || "upload";
}
function detectMimeByMagicBytes(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 255 && buf[1] === 216 && buf[2] === 255) {
    return { mime: "image/jpeg", ext: ".jpg" };
  }
  if (buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71 && buf[4] === 13 && buf[5] === 10 && buf[6] === 26 && buf[7] === 10) {
    return { mime: "image/png", ext: ".png" };
  }
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return { mime: "image/webp", ext: ".webp" };
  }
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { mime: "application/pdf", ext: ".pdf" };
  }
  return null;
}
function resolveUploadPathSafely(relPath) {
  const baseDir = getUploadsBaseDir();
  const normalized = path3.normalize(String(relPath || "")).replace(/^(\.\.(\/|\\|$))+/, "");
  const resolved = path3.resolve(baseDir, normalized);
  if (!resolved.startsWith(baseDir + path3.sep)) {
    throw new Error("Invalid file storage path.");
  }
  return resolved;
}
async function saveValidatedUserUpload(params) {
  const category = params.category === "document" ? "document" : "portrait";
  const maxBytes = category === "portrait" ? PORTRAIT_MAX_BYTES : DOCUMENT_MAX_BYTES;
  let rawBase64 = String(params.base64Payload || "").trim();
  const dataUrlMatch = /^data:([^;,]+)(?:;[^,]+)*;base64,(.+)$/i.exec(rawBase64);
  if (dataUrlMatch) {
    rawBase64 = dataUrlMatch[2];
  }
  if (!rawBase64) {
    throw new Error("Uploaded file payload is empty.");
  }
  const buffer = Buffer.from(rawBase64, "base64");
  if (buffer.length === 0) {
    throw new Error("Uploaded file could not be decoded.");
  }
  if (buffer.length > maxBytes) {
    throw new Error(
      `File exceeds the maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`
    );
  }
  const detected = detectMimeByMagicBytes(buffer);
  if (!detected) {
    throw new Error("Unsupported or invalid file content. Only valid JPG, PNG, WebP, or PDF files are accepted.");
  }
  if (category === "portrait" && detected.mime === "application/pdf") {
    throw new Error("Portrait photos must be JPG, PNG, or WebP images.");
  }
  const allowedDeclared = category === "portrait" ? ["image/jpeg", "image/jpg", "image/png", "image/webp"] : ["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"];
  const cleanDeclared = String(params.declaredMime || "").toLowerCase().trim();
  if (cleanDeclared && !allowedDeclared.includes(cleanDeclared)) {
    throw new Error("Declared file type is not permitted.");
  }
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const safeOriginal = sanitizeOriginalFilename(params.originalName);
  if (category === "document") {
    const existingDoc = await dbGet(
      `SELECT * FROM user_files WHERE user_id = ? AND file_category = 'document' AND sha256 = ? ORDER BY id DESC LIMIT 1`,
      [params.userId, sha256]
    );
    if (existingDoc) {
      try {
        const existingAbs = resolveUploadPathSafely(existingDoc.storage_rel_path);
        if (fs3.existsSync(existingAbs)) {
          if (params.biodataId && !existingDoc.biodata_id) {
            await dbRun("UPDATE user_files SET biodata_id = ? WHERE id = ?", [
              Number(params.biodataId),
              existingDoc.id
            ]);
          }
          return existingDoc;
        }
      } catch {
      }
    }
  }
  const baseDir = getUploadsBaseDir();
  const userDirRel = path3.join("users", String(params.userId));
  const userDirAbs = path3.resolve(baseDir, userDirRel);
  if (!userDirAbs.startsWith(baseDir + path3.sep)) {
    throw new Error("Invalid storage target directory.");
  }
  fs3.mkdirSync(userDirAbs, { recursive: true });
  const storedName = `${crypto.randomUUID()}${detected.ext}`;
  const relPath = path3.join(userDirRel, storedName);
  const absPath = resolveUploadPathSafely(relPath);
  fs3.writeFileSync(absPath, buffer, { mode: 416 });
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
      relPath.replace(/\\/g, "/")
    ]
  );
  const record = await dbGet("SELECT * FROM user_files WHERE id = ?", [
    inserted.lastInsertId
  ]);
  if (!record) {
    throw new Error("Failed to record uploaded file metadata.");
  }
  return record;
}
async function listUserFiles(userId) {
  return dbAll(
    "SELECT * FROM user_files WHERE user_id = ? ORDER BY id DESC LIMIT 100",
    [userId]
  );
}
async function getUserFileById(fileId) {
  return dbGet("SELECT * FROM user_files WHERE id = ?", [fileId]);
}
async function deleteUserFile(fileId, userId) {
  const row = await dbGet(
    "SELECT * FROM user_files WHERE id = ? AND user_id = ?",
    [fileId, userId]
  );
  if (!row) return false;
  try {
    const absPath = resolveUploadPathSafely(row.storage_rel_path);
    if (fs3.existsSync(absPath)) {
      fs3.unlinkSync(absPath);
    }
  } catch {
  }
  await dbRun("DELETE FROM user_files WHERE id = ? AND user_id = ?", [fileId, userId]);
  return true;
}
function getUploadsDiskStats() {
  const uploadsDir = getUploadsBaseDir();
  let fileCount = 0;
  let totalBytes = 0;
  const walk = (dir) => {
    if (!fs3.existsSync(dir)) return;
    for (const entry of fs3.readdirSync(dir, { withFileTypes: true })) {
      const full = path3.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        fileCount += 1;
        totalBytes += fs3.statSync(full).size;
      }
    }
  };
  walk(uploadsDir);
  return {
    uploadsDir,
    outsideGitRepo: isUploadsOutsideGitRepo(),
    fileCount,
    totalBytes
  };
}

// src/server/backup.ts
var MAGIC_HEADER = Buffer.from("CBENC1\0\0", "ascii");
function getBackupsBaseDir() {
  const configured = (process.env.BACKUP_DIR || "").trim();
  const baseDir = configured ? path4.resolve(configured) : path4.join(getPersistentStorageRoot(), "backups");
  fs4.mkdirSync(baseDir, { recursive: true });
  return baseDir;
}
function isBackupsOutsideGitRepo() {
  return isPathOutsideGitRepo(getBackupsBaseDir());
}
function getBackupRetentionDays() {
  const raw = Number(process.env.BACKUP_RETENTION_DAYS || 30);
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 30;
}
function getBackupCronHourUtc() {
  const raw = Number(process.env.BACKUP_CRON_HOUR_UTC ?? 2);
  if (!Number.isFinite(raw) || raw < 0 || raw > 23) return 2;
  return Math.floor(raw);
}
function getBackupSecret() {
  const envKey = (process.env.BACKUP_ENCRYPTION_KEY || "").trim();
  if (envKey.length >= 16) {
    return { secret: envKey, source: "env" };
  }
  const keyFile = path4.join(getBackupsBaseDir(), ".backup.key");
  if (fs4.existsSync(keyFile)) {
    const existing = fs4.readFileSync(keyFile, "utf8").trim();
    if (existing.length >= 32) {
      return { secret: existing, source: "keyfile" };
    }
  }
  const generated = crypto2.randomBytes(32).toString("hex");
  fs4.writeFileSync(keyFile, generated, { mode: 384 });
  return { secret: generated, source: "keyfile" };
}
function deriveAesKey(secret) {
  return crypto2.scryptSync(secret, "createbio-backup-aes256-salt-v1", 32);
}
function appendBackupTextLog(line) {
  try {
    const logPath = path4.join(getBackupsBaseDir(), "backup.log");
    fs4.appendFileSync(logPath, `[${(/* @__PURE__ */ new Date()).toISOString()}] ${line}
`, { encoding: "utf8" });
  } catch {
  }
}
function createTarBuffer(entries) {
  const blocks = [];
  const nowOctal = Math.floor(Date.now() / 1e3).toString(8).padStart(11, "0");
  for (const entry of entries) {
    const cleanName = entry.name.replace(/^\/+/, "").slice(0, 99);
    const header = Buffer.alloc(512, 0);
    header.write(cleanName, 0, 100, "utf8");
    header.write("0000640\0", 100, 8, "ascii");
    header.write("0000000\0", 108, 8, "ascii");
    header.write("0000000\0", 116, 8, "ascii");
    header.write(entry.content.length.toString(8).padStart(11, "0") + "\0", 124, 12, "ascii");
    header.write(nowOctal + "\0", 136, 12, "ascii");
    header.fill(32, 148, 156);
    header.write("0", 156, 1, "ascii");
    header.write("ustar\0", 257, 6, "ascii");
    header.write("00", 263, 2, "ascii");
    let checksum = 0;
    for (let i = 0; i < 512; i++) {
      checksum += header[i];
    }
    header.write(checksum.toString(8).padStart(6, "0") + "\0 ", 148, 8, "ascii");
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
function escapeSqlVal(val) {
  if (val === null || val === void 0) return "NULL";
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : "NULL";
  if (typeof val === "boolean") return val ? "1" : "0";
  const str = String(val).replace(/\\/g, "\\\\").replace(/\0/g, "\\0").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/'/g, "''");
  return `'${str}'`;
}
function buildSqlDumpFromSnapshot(snapshot) {
  const lines = [
    `-- CreateBio (createbio.store) Non-Destructive SQL Backup`,
    `-- Generated At: ${(/* @__PURE__ */ new Date()).toISOString()}`,
    `-- Engine: ${isMysqlEngine() ? "MySQL/MariaDB" : "SQLite"}`,
    ""
  ];
  for (const table of ALL_DATA_TABLES) {
    const rows = snapshot[table] || [];
    lines.push(`-- Table: ${table} (${rows.length} rows)`);
    for (const row of rows) {
      const cols = Object.keys(row);
      if (cols.length === 0) continue;
      const colList = cols.map((c) => `\`${c}\``).join(", ");
      const valList = cols.map((c) => escapeSqlVal(row[c])).join(", ");
      const insertKw = isMysqlEngine() ? "INSERT IGNORE INTO" : "INSERT OR IGNORE INTO";
      lines.push(`${insertKw} \`${table}\` (${colList}) VALUES (${valList});`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
function encryptBufferAes256Gcm(plainBuffer, secret) {
  const key = deriveAesKey(secret);
  const iv = crypto2.randomBytes(12);
  const cipher = crypto2.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([MAGIC_HEADER, iv, authTag, encrypted]);
}
function decryptBufferAes256Gcm(encBuffer, secret) {
  if (encBuffer.length < 36) {
    throw new Error("Encrypted backup file is truncated.");
  }
  if (!encBuffer.subarray(0, 8).equals(MAGIC_HEADER)) {
    throw new Error("Invalid encrypted backup magic header.");
  }
  const iv = encBuffer.subarray(8, 20);
  const authTag = encBuffer.subarray(20, 36);
  const ciphertext = encBuffer.subarray(36);
  const key = deriveAesKey(secret);
  const decipher = crypto2.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
function verifyEncryptedBackupFileOnDisk(filePath) {
  try {
    if (!fs4.existsSync(filePath)) {
      return { valid: false, sha256: "", sizeBytes: 0, error: "Archive file missing on disk." };
    }
    const raw = fs4.readFileSync(filePath);
    const sha256 = crypto2.createHash("sha256").update(raw).digest("hex");
    const { secret } = getBackupSecret();
    const decryptedGzip = decryptBufferAes256Gcm(raw, secret);
    const gunzippedTar = zlib.gunzipSync(decryptedGzip);
    if (gunzippedTar.length < 1024) {
      return { valid: false, sha256, sizeBytes: raw.length, error: "Decompressed tar payload too small." };
    }
    return { valid: true, sha256, sizeBytes: raw.length };
  } catch (err) {
    return {
      valid: false,
      sha256: "",
      sizeBytes: fs4.existsSync(filePath) ? fs4.statSync(filePath).size : 0,
      error: err instanceof Error ? err.message : "Decryption or checksum verification failed."
    };
  }
}
async function uploadToS3Compatible(archiveName, payload, sha256Hex) {
  const endpointRaw = (process.env.BACKUP_REMOTE_S3_ENDPOINT || "").trim().replace(/\/+$/, "");
  const bucket = (process.env.BACKUP_REMOTE_S3_BUCKET || "").trim();
  const region = (process.env.BACKUP_REMOTE_S3_REGION || "auto").trim();
  const accessKey = (process.env.BACKUP_REMOTE_S3_ACCESS_KEY || "").trim();
  const secretKey = (process.env.BACKUP_REMOTE_S3_SECRET_KEY || "").trim();
  if (!endpointRaw || !bucket || !accessKey || !secretKey) {
    return false;
  }
  const parsedUrl = new URL(`${endpointRaw}/${bucket}/createbio-backups/${archiveName}`);
  const host = parsedUrl.host;
  const now = /* @__PURE__ */ new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const service = "s3";
  const canonicalHeaders = `host:${host}
x-amz-content-sha256:${sha256Hex}
x-amz-date:${amzDate}
`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "PUT",
    parsedUrl.pathname,
    "",
    canonicalHeaders,
    signedHeaders,
    sha256Hex
  ].join("\n");
  const algorithm = "AWS4-HMAC-SHA256";
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    algorithm,
    amzDate,
    credentialScope,
    crypto2.createHash("sha256").update(canonicalRequest).digest("hex")
  ].join("\n");
  const hmac = (key, msg) => crypto2.createHmac("sha256", key).update(msg).digest();
  const kDate = hmac(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = crypto2.createHmac("sha256", kSigning).update(stringToSign).digest("hex");
  const authorization = `${algorithm} Credential=${accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const res = await fetch(parsedUrl.toString(), {
    method: "PUT",
    headers: {
      Host: host,
      "Content-Type": "application/octet-stream",
      "x-amz-date": amzDate,
      "x-amz-content-sha256": sha256Hex,
      Authorization: authorization
    },
    body: new Uint8Array(payload)
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`External S3/R2 upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  return true;
}
async function sendFailureAlert(errorMessage) {
  const webhookUrl = (process.env.ALERT_WEBHOOK_URL || "").trim();
  if (!webhookUrl) return;
  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service: "createbio.store",
        severity: "critical",
        event: "backup_failed",
        message: errorMessage,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        alertEmail: (process.env.ALERT_EMAIL || "").trim() || void 0
      })
    });
  } catch {
  }
}
function enforceRetentionPolicy(retentionDays, keepFilename) {
  const backupDir = getBackupsBaseDir();
  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1e3;
  let prunedCount = 0;
  for (const name of fs4.readdirSync(backupDir)) {
    if (!name.startsWith("createbio-backup-")) continue;
    if (name === keepFilename || name === `${keepFilename}.sha256`) continue;
    const fullPath = path4.join(backupDir, name);
    try {
      const stat = fs4.statSync(fullPath);
      if (stat.isFile() && stat.mtimeMs < cutoffMs) {
        fs4.unlinkSync(fullPath);
        prunedCount += 1;
      }
    } catch {
    }
  }
  return prunedCount;
}
async function runAutomatedBackup(triggeredBy = "manual", backupType = "full") {
  const startMs = Date.now();
  const backupDir = getBackupsBaseDir();
  const ts = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
  const archiveName = `createbio-backup-${backupType}-${ts}.tar.gz.enc`;
  const archivePath = path4.join(backupDir, archiveName);
  let dbSizeBytes = 0;
  let uploadsSizeBytes = 0;
  let totalSizeBytes = 0;
  let sha256Checksum = "";
  let verified = 0;
  let externalStatus = "local_only";
  try {
    const entries = [];
    if (backupType === "full" || backupType === "database") {
      const snapshot = await getAllTableSnapshots();
      const jsonBuf = Buffer.from(
        JSON.stringify(
          {
            exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
            engine: isMysqlEngine() ? "mysql" : "sqlite",
            tables: snapshot
          },
          null,
          2
        ),
        "utf8"
      );
      const sqlBuf = Buffer.from(buildSqlDumpFromSnapshot(snapshot), "utf8");
      entries.push({ name: "database/snapshot.json", content: jsonBuf });
      entries.push({ name: "database/dump.sql", content: sqlBuf });
      dbSizeBytes += jsonBuf.length + sqlBuf.length;
      const sqlite = getSqliteInstance();
      if (sqlite) {
        const tmpDbCopy = path4.join(backupDir, `.tmp-sqlite-${ts}.db`);
        await sqlite.backup(tmpDbCopy);
        const rawDb = fs4.readFileSync(tmpDbCopy);
        fs4.unlinkSync(tmpDbCopy);
        entries.push({ name: "database/createbio.db", content: rawDb });
        dbSizeBytes += rawDb.length;
      }
    }
    if (backupType === "full" || backupType === "uploads") {
      const uploadsDir = getUploadsBaseDir();
      const walkUploads = (dir) => {
        if (!fs4.existsSync(dir)) return;
        for (const item of fs4.readdirSync(dir, { withFileTypes: true })) {
          const full = path4.join(dir, item.name);
          if (item.isDirectory()) {
            walkUploads(full);
          } else if (item.isFile()) {
            const rel = path4.relative(uploadsDir, full).replace(/\\/g, "/");
            const buf = fs4.readFileSync(full);
            uploadsSizeBytes += buf.length;
            entries.push({ name: `uploads/${rel}`, content: buf });
          }
        }
      };
      walkUploads(uploadsDir);
    }
    const runtimeInfo = await getDatabaseRuntimeInfo();
    const uploadsStats = getUploadsDiskStats();
    const manifestBuf = Buffer.from(
      JSON.stringify(
        {
          app: "createbio.store",
          backupType,
          triggeredBy,
          createdAt: (/* @__PURE__ */ new Date()).toISOString(),
          dbEngine: runtimeInfo.engine,
          dbLocation: isMysqlEngine() ? "Hostinger MySQL" : path4.basename(runtimeInfo.location),
          tableRowCounts: runtimeInfo.tables,
          uploadsFileCount: uploadsStats.fileCount,
          retentionDays: getBackupRetentionDays()
        },
        null,
        2
      ),
      "utf8"
    );
    entries.push({ name: "config/manifest.json", content: manifestBuf });
    const tarBuf = createTarBuffer(entries);
    const gzipBuf = zlib.gzipSync(tarBuf, { level: 6 });
    const { secret, source: keySource } = getBackupSecret();
    const encryptedBuf = encryptBufferAes256Gcm(gzipBuf, secret);
    fs4.writeFileSync(archivePath, encryptedBuf, { mode: 384 });
    const check = verifyEncryptedBackupFileOnDisk(archivePath);
    if (!check.valid) {
      throw new Error(check.error || "Encrypted archive failed post-write integrity verification.");
    }
    verified = 1;
    sha256Checksum = check.sha256;
    totalSizeBytes = check.sizeBytes;
    fs4.writeFileSync(`${archivePath}.sha256`, `${sha256Checksum}  ${archiveName}
`, {
      mode: 384
    });
    const s3Configured = Boolean(
      (process.env.BACKUP_REMOTE_S3_ENDPOINT || "").trim() && (process.env.BACKUP_REMOTE_S3_BUCKET || "").trim()
    );
    const webhookRemote = (process.env.BACKUP_REMOTE_WEBHOOK_URL || "").trim();
    if (s3Configured) {
      try {
        await uploadToS3Compatible(archiveName, encryptedBuf, sha256Checksum);
        externalStatus = "synced_s3";
      } catch (extErr) {
        externalStatus = "external_sync_failed";
        appendBackupTextLog(
          `WARN external S3 copy failed for ${archiveName}: ${extErr instanceof Error ? extErr.message : String(extErr)}`
        );
      }
    } else if (webhookRemote) {
      try {
        const resp = await fetch(webhookRemote, {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
            "X-CreateBio-Backup-Name": archiveName,
            "X-CreateBio-SHA256": sha256Checksum
          },
          body: new Uint8Array(encryptedBuf)
        });
        externalStatus = resp.ok ? "synced_webhook" : "external_sync_failed";
      } catch {
        externalStatus = "external_sync_failed";
      }
    }
    const prunedCount = enforceRetentionPolicy(getBackupRetentionDays(), archiveName);
    const durationMs = Date.now() - startMs;
    const notes = `Encrypted (${keySource === "env" ? "ENV key" : "server keyfile"}) & verified SHA-256.${prunedCount > 0 ? ` Pruned ${prunedCount} expired file(s) > ${getBackupRetentionDays()}d.` : ""}`;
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
        notes
      ]
    );
    appendBackupTextLog(
      `SUCCESS type=${backupType} by=${triggeredBy} file=${archiveName} size=${totalSizeBytes} sha256=${sha256Checksum} external=${externalStatus}`
    );
    await logUserActivity(
      null,
      triggeredBy === "manual" ? "admin" : "system",
      "backup_completed",
      `Backup ${archiveName} (${totalSizeBytes} bytes, verified)`
    );
    const row = await dbGet("SELECT * FROM backup_logs WHERE id = ?", [
      inserted.lastInsertId
    ]);
    return row;
  } catch (err) {
    const durationMs = Date.now() - startMs;
    const message = err instanceof Error ? err.message : "Backup execution failed.";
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
        message
      ]
    );
    appendBackupTextLog(`FAILED type=${backupType} by=${triggeredBy} error=${message}`);
    await sendFailureAlert(message);
    const row = await dbGet("SELECT * FROM backup_logs WHERE id = ?", [
      inserted.lastInsertId
    ]);
    return row;
  }
}
function getNextScheduledBackupIso() {
  const hourUtc = getBackupCronHourUtc();
  const now = /* @__PURE__ */ new Date();
  const candidate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hourUtc, 0, 0)
  );
  if (candidate.getTime() <= now.getTime()) {
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }
  return candidate.toISOString();
}
async function getAdminBackupOverview() {
  const [logs, deploymentLogs, integrity, runtimeInfo] = await Promise.all([
    dbAll("SELECT * FROM backup_logs ORDER BY id DESC LIMIT 60"),
    dbAll("SELECT * FROM deployment_logs ORDER BY id DESC LIMIT 15"),
    runDataIntegrityCheck(),
    getDatabaseRuntimeInfo()
  ]);
  const lastSuccess = logs.find((l) => l.status === "success") || null;
  const activeFailureAlert = logs.find((l) => l.status === "failed" && !l.alert_acknowledged) || null;
  const uploadsStats = getUploadsDiskStats();
  const backupDir = getBackupsBaseDir();
  const remoteConfigured = Boolean(
    (process.env.BACKUP_REMOTE_S3_ENDPOINT || "").trim() && (process.env.BACKUP_REMOTE_S3_BUCKET || "").trim() || (process.env.BACKUP_REMOTE_WEBHOOK_URL || "").trim()
  );
  return {
    summary: {
      lastSuccessfulAt: lastSuccess?.created_at || null,
      lastSuccessArchive: lastSuccess?.archive_name || null,
      lastSuccessSizeBytes: lastSuccess?.total_size_bytes || 0,
      nextScheduledAt: getNextScheduledBackupIso(),
      cronScheduleLabel: `Daily at ${String(getBackupCronHourUtc()).padStart(2, "0")}:00 UTC`,
      retentionDays: getBackupRetentionDays(),
      dbConnected: integrity.dbConnected,
      dbEngine: runtimeInfo.engine,
      dbPersistent: integrity.dbPersistent,
      dbOutsideGit: integrity.dbOutsideGit,
      dbLocation: isMysqlEngine() ? getDbLocation().replace(/:[^@]*@/, ":***@") : runtimeInfo.location,
      dbSizeBytes: runtimeInfo.dbSizeBytes,
      dbTables: runtimeInfo.tables,
      dbBackupStatus: lastSuccess ? "verified" : "pending_first_backup",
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
      uploadsBackupStatus: lastSuccess ? "verified" : "pending_first_backup",
      backupsDir: backupDir,
      backupsOutsideGit: isBackupsOutsideGitRepo(),
      encryptionKeyFromEnv: (process.env.BACKUP_ENCRYPTION_KEY || "").trim().length >= 16,
      externalStorageConfigured: remoteConfigured,
      activeFailureAlert
    },
    logs,
    deployments: deploymentLogs
  };
}
var schedulerStarted = false;
function startBackupScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;
  const checkDailySchedule = async () => {
    try {
      const now = /* @__PURE__ */ new Date();
      const targetHour = getBackupCronHourUtc();
      const todayPrefix = now.toISOString().slice(0, 10);
      const recent = await dbGet(
        `SELECT COUNT(*) as c FROM backup_logs
         WHERE status = 'success' AND triggered_by = 'cron' AND created_at LIKE ?`,
        [`${todayPrefix}%`]
      );
      if (Number(recent?.c || 0) === 0 && now.getUTCHours() >= targetHour) {
        await runAutomatedBackup("cron", "full");
      }
    } catch {
    }
  };
  setTimeout(() => {
    checkDailySchedule();
  }, 2e4);
  setInterval(() => {
    checkDailySchedule();
  }, 60 * 60 * 1e3);
}

// src/server/routes.ts
import crypto4 from "crypto";
import bcrypt from "bcryptjs";
import express from "express";
import fs5 from "fs";
import path5 from "path";

// src/server/gemini.ts
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
var AiServiceError = class extends Error {
  constructor(message, statusCode = 503) {
    super(message);
    this.name = "AiServiceError";
    this.statusCode = statusCode;
  }
};
var cachedClient = null;
function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new AiServiceError("GEMINI_API_KEY is not configured in server secrets.", 503);
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 12e3,
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return cachedClient;
}
var TASK_INSTRUCTIONS = {
  about_me: 'Write a cohesive, warm, and dignified "About Me" paragraph for a biodata based strictly on the provided profile fields or notes.',
  rewrite_elegant: "Rewrite the provided user notes or draft text into refined, graceful biodata prose without changing or adding any personal facts.",
  family_intro: "Compose a respectful, well-structured family introduction paragraph highlighting parents, siblings, values, and hometown using only the provided family details.",
  education_career: "Craft a polished education and career summary paragraph highlighting qualifications, institution, role, and experience based strictly on the provided data.",
  partner_pref: "Write a polite, respectful, and thoughtful Partner Preferences statement based on the provided notes or profile context without sounding demanding.",
  grammar_fix: "Correct grammar, spelling, punctuation, and sentence flow in the provided text while preserving the exact meaning and facts.",
  professional_tone: "Convert the provided casual notes into clear, articulate, and dignified formal language suitable for a personal or family biodata.",
  intro_variants: "Provide two clearly labeled options using ONLY the provided facts: 1) Short Introduction (2-3 crisp sentences) and 2) Detailed Introduction (a warm 5-6 sentence narrative).",
  job_objective: "Write a crisp, achievement-oriented 2-3 sentence Career Objective / Professional Summary for a Job Biodata based strictly on the provided target role, qualifications, skills, and experience."
};
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function isTransientCapacityError(err) {
  const raw = (err instanceof Error ? `${err.name} ${err.message}` : String(err)).toLowerCase();
  return raw.includes("503") || raw.includes("unavailable") || raw.includes("high demand") || raw.includes("429") || raw.includes("resource_exhausted") || raw.includes("500") || raw.includes("502") || raw.includes("504") || raw.includes("internal") || raw.includes("deadline_exceeded") || raw.includes("abort") || raw.includes("timeout") || raw.includes("timed out") || raw.includes("etimedout") || raw.includes("econnreset") || raw.includes("fetch failed");
}
function formatFriendlyAiError(err) {
  if (err instanceof AiServiceError) {
    return err;
  }
  const raw = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  const lower = raw.toLowerCase();
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED")) {
    return new AiServiceError(
      "The server Gemini API key is missing or invalid. Please check Settings > Secrets.",
      503
    );
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return new AiServiceError(
      "AI rate limit temporarily reached. Please wait a moment before trying again.",
      429
    );
  }
  if (lower.includes("abort") || lower.includes("timeout") || lower.includes("timed out") || lower.includes("deadline_exceeded")) {
    return new AiServiceError(
      "The AI writing service took too long to respond. Please click Generate Draft again.",
      503
    );
  }
  if (raw.includes("503") || raw.includes("UNAVAILABLE") || lower.includes("high demand")) {
    return new AiServiceError(
      "The AI writing service is temporarily experiencing high traffic. Please wait a few seconds and click Generate Draft again.",
      503
    );
  }
  const rawMsg = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(rawMsg);
    if (parsed?.error?.message) {
      return new AiServiceError(parsed.error.message, 503);
    }
  } catch {
  }
  return new AiServiceError(rawMsg || "Unable to generate biodata copy right now.", 503);
}
function hasAnyContextValues(ctx) {
  const sections = [ctx.personal, ctx.educationCareer, ctx.family, ctx.lifestyle, ctx.contact, ctx.jobProfile];
  return sections.some(
    (section) => section && Object.values(section).some(
      (v) => typeof v === "string" && v.trim().length > 0 || Array.isArray(v) && v.length > 0
    )
  );
}
async function generateBiodataCopy(req) {
  const ai = getAiClient();
  const taskDesc = TASK_INSTRUCTIONS[req.taskType] || TASK_INSTRUCTIONS.about_me;
  const cleanContext = req.biodataContext ? {
    ...req.biodataContext,
    personal: req.biodataContext.personal ? { ...req.biodataContext.personal, profilePhoto: void 0 } : void 0,
    jobProfile: req.biodataContext.jobProfile ? { ...req.biodataContext.jobProfile, profilePhoto: void 0 } : void 0
  } : {};
  if (!req.sourceText?.trim() && !hasAnyContextValues(cleanContext)) {
    throw new AiServiceError(
      "Please enter some draft notes or fill in profile details in the builder before generating.",
      400
    );
  }
  const systemInstruction = [
    "You are an expert biodata editor helping individuals and families write graceful, honest, culturally respectful personal, career, and family biodata text.",
    "STRICT NON-FABRICATION RULE: Never invent, guess, or embellish facts (such as degrees, income, height, religion, caste, family occupations, hobbies, or cities) that are not explicitly present in the provided JSON context or source text.",
    'If a detail is missing or empty, simply omit it smoothly without mentioning placeholders like "[Insert X]".',
    `Target Language: ${req.language}. Write the entire output naturally in ${req.language} (using authentic Bengali script for Bengali, Devanagari script for Hindi, or natural English for English).`,
    `Writing Style: ${req.styleTone}.`,
    "Keep output clean plain text without markdown asterisks, bullet clutter, or meta commentary. Return only the ready-to-use biodata text."
  ].join("\n");
  const prompt = [
    `Task: ${taskDesc}`,
    req.sourceText?.trim() ? `User Draft / Notes:
${req.sourceText.trim()}` : "",
    hasAnyContextValues(cleanContext) ? `Verified Profile Facts (JSON):
${JSON.stringify(cleanContext, null, 2)}` : ""
  ].filter(Boolean).join("\n\n");
  const attempts = [
    { model: "gemini-4-hydrogen", useLowThinking: true, timeoutMs: 11e3, delayMs: 0 },
    { model: "gemini-3.1-flash-lite", useLowThinking: false, timeoutMs: 9e3, delayMs: 250 },
    { model: "gemini-3.1-flash-lite", useLowThinking: false, timeoutMs: 9e3, delayMs: 400 }
  ];
  let lastError;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), attempt.timeoutMs);
    try {
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: prompt,
        config: {
          systemInstruction,
          abortSignal: controller.signal,
          httpOptions: {
            timeout: attempt.timeoutMs
          },
          ...attempt.useLowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}
        }
      });
      const text = (response.text ?? "").trim();
      if (text) {
        return text;
      }
    } catch (err) {
      lastError = err;
      if (!isTransientCapacityError(err)) {
        throw formatFriendlyAiError(err);
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw formatFriendlyAiError(lastError);
}

// src/server/totp.ts
import crypto3 from "crypto";
var BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < buf.length; i += 1) {
    value = value << 8 | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[value >>> bits - 5 & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[value << 5 - bits & 31];
  }
  return output;
}
function base32Decode(input) {
  const clean = input.toUpperCase().replace(/[\s=-]+/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) {
      throw new Error("Invalid Base32 secret character.");
    }
    value = value << 5 | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push(value >>> bits - 8 & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}
function generateTotpSecret(byteLength = 20) {
  return base32Encode(crypto3.randomBytes(byteLength));
}
function generateHotpCode(secretBase32, counter, digits = 6) {
  const key = base32Decode(secretBase32);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(Math.floor(counter)), 0);
  const hmac = crypto3.createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const binary = (hmac[offset] & 127) << 24 | (hmac[offset + 1] & 255) << 16 | (hmac[offset + 2] & 255) << 8 | hmac[offset + 3] & 255;
  const mod = 10 ** digits;
  return String(binary % mod).padStart(digits, "0");
}
function verifyTotpCode(secretBase32, candidateCode, window = 1, timestampMs = Date.now(), periodSeconds = 30) {
  const cleaned = String(candidateCode || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(cleaned)) {
    return false;
  }
  let baseCounter;
  try {
    base2Check(secretBase32);
    baseCounter = Math.floor(timestampMs / 1e3 / periodSeconds);
  } catch {
    return false;
  }
  const candidateBuf = Buffer.from(cleaned, "utf8");
  for (let offset = -window; offset <= window; offset += 1) {
    const step = baseCounter + offset;
    if (step < 0) continue;
    const expected = generateHotpCode(secretBase32, step, 6);
    const expectedBuf = Buffer.from(expected, "utf8");
    if (expectedBuf.length === candidateBuf.length && crypto3.timingSafeEqual(expectedBuf, candidateBuf)) {
      return true;
    }
  }
  return false;
}
function base2Check(secretBase32) {
  const key = base32Decode(secretBase32);
  if (key.length < 10) {
    throw new Error("TOTP secret too short.");
  }
}
function buildOtpAuthUri(accountEmail, secretBase32, issuer = "CreateBio Admin") {
  const encodedIssuer = encodeURIComponent(issuer);
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secretBase32)}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
}
function generateRecoveryCodes(count = 8) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const plaintext = [];
  const hashes = [];
  for (let i = 0; i < count; i += 1) {
    const bytes = crypto3.randomBytes(8);
    let raw = "";
    for (let j = 0; j < 8; j += 1) {
      raw += alphabet[bytes[j] % alphabet.length];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    plaintext.push(formatted);
    hashes.push(hashRecoveryCode(formatted));
  }
  return { plaintext, hashes };
}
function normalizeRecoveryCode(code) {
  return String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
function hashRecoveryCode(code) {
  const normalized = normalizeRecoveryCode(code);
  return crypto3.createHash("sha256").update(normalized).digest("hex");
}
function parseRecoveryHashes(storedJson) {
  if (!storedJson) return [];
  try {
    const parsed = JSON.parse(storedJson);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function verifyAndConsumeRecoveryCode(storedJson, candidateCode) {
  const hashes = parseRecoveryHashes(storedJson);
  const normalized = normalizeRecoveryCode(candidateCode);
  if (normalized.length < 6 || hashes.length === 0) {
    return {
      valid: false,
      remainingHashesJson: JSON.stringify(hashes),
      remainingCount: hashes.length
    };
  }
  const candidateHash = hashRecoveryCode(normalized);
  const candidateBuf = Buffer.from(candidateHash, "utf8");
  let matchedIndex = -1;
  for (let i = 0; i < hashes.length; i += 1) {
    const targetBuf = Buffer.from(hashes[i], "utf8");
    if (targetBuf.length === candidateBuf.length && crypto3.timingSafeEqual(targetBuf, candidateBuf)) {
      matchedIndex = i;
      break;
    }
  }
  if (matchedIndex === -1) {
    return {
      valid: false,
      remainingHashesJson: JSON.stringify(hashes),
      remainingCount: hashes.length
    };
  }
  const updated = hashes.filter((_, idx) => idx !== matchedIndex);
  return {
    valid: true,
    remainingHashesJson: JSON.stringify(updated),
    remainingCount: updated.length
  };
}

// src/server/routes.ts
var router = express.Router();
var SESSION_COOKIE = "cb_session";
var ADMIN_COOKIE = "cb_admin_session";
var CSRF_COOKIE = "cb_csrf";
var USER_SESSION_TIMEOUT_MS = 20 * 60 * 1e3;
var USER_SESSION_TIMEOUT_SECONDS = 20 * 60;
var ADMIN_SESSION_TIMEOUT_MS = 10 * 60 * 1e3;
var ADMIN_SESSION_TIMEOUT_SECONDS = 10 * 60;
var CSRF_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1e3;
var asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
var rateBuckets = /* @__PURE__ */ new Map();
function rateLimit(prefix, maxRequests, windowMs) {
  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const key = `${prefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      return res.status(429).json({
        error: "Too many requests. Please wait a moment before trying again."
      });
    }
    bucket.count += 1;
    return next();
  };
}
var cachedCsrfSecret = null;
async function getCsrfSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (cachedCsrfSecret) {
    return cachedCsrfSecret;
  }
  const row = await dbGet(
    "SELECT setting_value FROM website_settings WHERE setting_key = 'internal_csrf_secret'"
  );
  if (row?.setting_value && row.setting_value.length >= 32) {
    cachedCsrfSecret = row.setting_value;
    return cachedCsrfSecret;
  }
  const generated = crypto4.randomBytes(32).toString("hex");
  await upsertSetting("internal_csrf_secret", generated);
  cachedCsrfSecret = generated;
  return generated;
}
async function createSignedCsrfToken() {
  const nonce = crypto4.randomBytes(24).toString("hex");
  const secret = await getCsrfSecret();
  const sig = crypto4.createHmac("sha256", secret).update(nonce).digest("hex");
  return `${nonce}.${sig}`;
}
async function verifySignedCsrfToken(token) {
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [nonce, sig] = parts;
  if (!nonce || !sig || nonce.length < 32) return false;
  const secret = await getCsrfSecret();
  const expected = crypto4.createHmac("sha256", secret).update(nonce).digest("hex");
  if (sig.length !== expected.length) return false;
  return crypto4.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}
function isRequestHttps(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  return req.secure || proto.includes("https") || (process.env.APP_URL || "").startsWith("https://");
}
function getCookieOptions(req, httpOnly, maxAgeMs = USER_SESSION_TIMEOUT_MS) {
  const isHttps = isRequestHttps(req);
  return {
    httpOnly,
    sameSite: isHttps ? "none" : "lax",
    secure: isHttps,
    path: "/",
    maxAge: maxAgeMs
  };
}
async function createSignedTimedPayload(payload, ttlMs) {
  const secret = await getCsrfSecret();
  const body = {
    ...payload,
    nonce: crypto4.randomBytes(12).toString("hex"),
    exp: Date.now() + ttlMs
  };
  const encoded = Buffer.from(JSON.stringify(body), "utf8").toString("base64url");
  const sig = crypto4.createHmac("sha256", secret).update(encoded).digest("hex");
  return `${encoded}.${sig}`;
}
async function verifySignedTimedPayload(token) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const secret = await getCsrfSecret();
  const expected = crypto4.createHmac("sha256", secret).update(encoded).digest("hex");
  if (sig.length !== expected.length) return null;
  if (!crypto4.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed || typeof parsed.exp !== "number" || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
async function getOrCreateCsrfToken(req, res) {
  const existing = req.cookies?.[CSRF_COOKIE];
  if (typeof existing === "string" && await verifySignedCsrfToken(existing)) {
    return existing;
  }
  const token = await createSignedCsrfToken();
  res.cookie(CSRF_COOKIE, token, getCookieOptions(req, false, CSRF_COOKIE_MAX_AGE_MS));
  return token;
}
var verifyCsrf = asyncHandler(async (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return next();
  }
  const cookieToken = typeof req.cookies?.[CSRF_COOKIE] === "string" ? req.cookies[CSRF_COOKIE] : "";
  const headerToken = typeof req.headers["x-csrf-token"] === "string" ? req.headers["x-csrf-token"] : "";
  if (!headerToken) {
    return res.status(403).json({ error: "Invalid or missing CSRF verification token." });
  }
  if (cookieToken) {
    if (cookieToken !== headerToken) {
      return res.status(403).json({ error: "Invalid or missing CSRF verification token." });
    }
    if (await verifySignedCsrfToken(headerToken) || headerToken.length >= 32) {
      return next();
    }
    return res.status(403).json({ error: "Invalid or missing CSRF verification token." });
  }
  if (!await verifySignedCsrfToken(headerToken)) {
    return res.status(403).json({ error: "Invalid or missing CSRF verification token." });
  }
  return next();
});
async function createSession(subjectId, subjectType, req, res) {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  await dbRun("DELETE FROM sessions WHERE expires_at <= ?", [nowIso]);
  const timeoutMs = subjectType === "admin" ? ADMIN_SESSION_TIMEOUT_MS : USER_SESSION_TIMEOUT_MS;
  const sessionId = crypto4.randomBytes(32).toString("hex");
  const csrfToken = await createSignedCsrfToken();
  const expiresAt = new Date(Date.now() + timeoutMs).toISOString();
  await dbRun(
    "INSERT INTO sessions (id, subject_id, subject_type, csrf_token, expires_at) VALUES (?, ?, ?, ?, ?)",
    [sessionId, subjectId, subjectType, csrfToken, expiresAt]
  );
  const cookieName = subjectType === "admin" ? ADMIN_COOKIE : SESSION_COOKIE;
  res.cookie(cookieName, sessionId, getCookieOptions(req, true, timeoutMs));
  res.cookie(CSRF_COOKIE, csrfToken, getCookieOptions(req, false, CSRF_COOKIE_MAX_AGE_MS));
  return expiresAt;
}
async function refreshSessionExpiry(sessionId, cookieName, subjectType, req, res) {
  const timeoutMs = subjectType === "admin" ? ADMIN_SESSION_TIMEOUT_MS : USER_SESSION_TIMEOUT_MS;
  const expiresAt = new Date(Date.now() + timeoutMs).toISOString();
  await dbRun("UPDATE sessions SET expires_at = ? WHERE id = ?", [expiresAt, sessionId]);
  res.cookie(cookieName, sessionId, getCookieOptions(req, true, timeoutMs));
  return expiresAt;
}
var attachUser = asyncHandler(async (req, res, next) => {
  const sid = req.cookies?.[SESSION_COOKIE];
  if (sid) {
    const sess = await dbGet(
      `SELECT subject_id, expires_at FROM sessions WHERE id = ? AND subject_type = 'user'`,
      [sid]
    );
    if (sess) {
      if (new Date(sess.expires_at).getTime() > Date.now()) {
        const user = await dbGet(
          "SELECT id, name, email, plan, ai_credits_used, consent_given, created_at FROM users WHERE id = ?",
          [sess.subject_id]
        );
        if (user) {
          req.authUser = user;
          req.userSessionId = sid;
          req.userSessionExpiresAt = sess.expires_at;
        }
      } else {
        await dbRun("DELETE FROM sessions WHERE id = ?", [sid]);
        const opts = getCookieOptions(req, true, USER_SESSION_TIMEOUT_MS);
        res.clearCookie(SESSION_COOKIE, { path: "/", sameSite: opts.sameSite, secure: opts.secure });
        req.userSessionExpired = true;
      }
    }
  }
  return next();
});
function requireUser(req, res, next) {
  if (!req.authUser) {
    if (req.userSessionExpired) {
      return res.status(401).json({
        error: "Your session expired after 20 minutes of inactivity. Please sign in again.",
        sessionExpired: true
      });
    }
    return res.status(401).json({ error: "Authentication required. Please sign in." });
  }
  return next();
}
var requireAdmin = asyncHandler(async (req, res, next) => {
  const sid = req.cookies?.[ADMIN_COOKIE];
  if (!sid) {
    return res.status(401).json({ error: "Administrator authentication required." });
  }
  const sess = await dbGet(
    `SELECT subject_id, expires_at FROM sessions WHERE id = ? AND subject_type = 'admin'`,
    [sid]
  );
  if (!sess) {
    return res.status(401).json({ error: "Administrator session expired." });
  }
  if (new Date(sess.expires_at).getTime() <= Date.now()) {
    await dbRun("DELETE FROM sessions WHERE id = ?", [sid]);
    const opts = getCookieOptions(req, true, ADMIN_SESSION_TIMEOUT_MS);
    res.clearCookie(ADMIN_COOKIE, { path: "/", sameSite: opts.sameSite, secure: opts.secure });
    return res.status(401).json({
      error: "Administrator session expired after 10 minutes of inactivity. Please sign in again.",
      sessionExpired: true
    });
  }
  const admin = await dbGet("SELECT id, name, email, role, totp_enabled FROM admin_users WHERE id = ?", [sess.subject_id]);
  if (!admin) {
    return res.status(403).json({ error: "Access denied." });
  }
  req.authAdmin = {
    id: admin.id,
    name: admin.name,
    email: admin.email,
    role: admin.role,
    twoFactorEnabled: Boolean(admin.totp_enabled)
  };
  req.adminSessionId = sid;
  req.adminSessionExpiresAt = sess.expires_at;
  return next();
});
function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
router.use(attachUser);
router.get(
  "/health",
  asyncHandler(async (_req, res) => {
    const key = (process.env.GEMINI_API_KEY || "").trim();
    let dbConnected = false;
    try {
      await dbGet("SELECT 1 as ok");
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
    const dbEngine = isMysqlEngine() ? "mysql" : "sqlite";
    const dbPersistent = isMysqlEngine() || isDbOutsideGitRepo();
    res.status(dbConnected ? 200 : 503).json({
      status: dbConnected ? "ok" : "degraded",
      service: "createbio.store",
      dbConnected,
      dbEngine,
      dbPersistent,
      geminiConfigured: Boolean(key && key !== "MY_GEMINI_API_KEY")
    });
  })
);
router.get(
  "/auth/csrf",
  asyncHandler(async (req, res) => {
    const token = await getOrCreateCsrfToken(req, res);
    res.json({ csrfToken: token });
  })
);
router.get(
  "/config",
  asyncHandler(async (_req, res) => {
    const s = await getSettingsMap();
    const faqs = await dbAll(
      "SELECT id, question, answer, category, sort_order FROM faqs ORDER BY sort_order ASC, id ASC"
    );
    const ads = await dbAll("SELECT id, slot_key, slot_name, ad_client, ad_slot_id, is_enabled FROM ad_placements");
    res.json({
      site: {
        siteName: s.site_name || "CreateBio",
        domain: s.site_domain || "https://createbio.store",
        tagline: s.tagline || "Your Story. Your Biodata. Beautifully Created.",
        heroHeadline: s.hero_headline || "Your Story. Your Biodata. Beautifully Created.",
        heroSubheadline: s.hero_subheadline || "",
        supportEmail: s.support_email || "support@createbio.store",
        whatsappEnabled: s.whatsapp_enabled !== "0",
        whatsappNumber: (s.whatsapp_number || process.env.SUPPORT_WHATSAPP_NUMBER || "").replace(/\D/g, ""),
        whatsappMessage: s.whatsapp_message || "Hi CreateBio Support, I need help with my biodata.",
        razorpayMode: s.razorpay_mode || "test",
        adsenseGlobalEnabled: s.adsense_global_enabled === "1",
        adsensePublisherId: s.adsense_publisher_id || "",
        gaEnabled: s.ga_enabled !== void 0 ? s.ga_enabled === "1" : true,
        gaMeasurementId: s.ga_measurement_id || process.env.GA_MEASUREMENT_ID || "G-QZXZEYDCM3",
        gscVerificationCode: s.gsc_verification_code || process.env.GSC_VERIFICATION_CODE || "EJFxlagt7XP9E0DbvBeJtDR5T-KKZmH9sT3pdAImmoQ",
        gscHtmlFileToken: s.gsc_html_file_token || process.env.GSC_HTML_FILE_TOKEN || ""
      },
      pricing: {
        currency: s.currency || "INR",
        currencySymbol: s.currency_symbol || "\u20B9",
        freePrice: Number(s.free_price || 0),
        premiumMonthlyPrice: Number(s.premium_monthly_price || 299),
        premiumLifetimePrice: Number(s.premium_lifetime_price || 799),
        freeAiLimit: Number(s.free_ai_limit || 5),
        premiumAiLimit: Number(s.premium_ai_limit || 100),
        freeMaxBiodatas: Number(s.free_max_biodatas || 2),
        premiumMaxBiodatas: Number(s.premium_max_biodatas || 25)
      },
      faqs,
      ads: ads.map((a) => ({ ...a, is_enabled: Boolean(a.is_enabled) }))
    });
  })
);
router.get(
  "/templates",
  asyncHandler(async (_req, res) => {
    const rows = await dbAll(
      `SELECT id, slug, name, category, tier, layout, motif, description,
              primary_color as primaryColor, accent_color as accentColor,
              background_color as backgroundColor, surface_color as surfaceColor,
              text_color as textColor, muted_color as mutedColor,
              font_heading as fontHeading, font_body as fontBody,
              is_active as isActive
       FROM templates WHERE is_active = 1 ORDER BY id ASC`
    );
    res.json({
      templates: rows.map((r) => ({ ...r, isActive: Boolean(r.isActive) }))
    });
  })
);
router.post(
  "/contact",
  rateLimit("contact", 8, 10 * 60 * 1e3),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { name, email, subject, message } = req.body || {};
    if (!name || !email || !subject || !message) {
      return res.status(400).json({ error: "All fields are required." });
    }
    if (!isValidEmail(String(email))) {
      return res.status(400).json({ error: "Please provide a valid email address." });
    }
    await dbRun(
      "INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)",
      [
        String(name).trim().slice(0, 120),
        String(email).trim().slice(0, 160),
        String(subject).trim().slice(0, 180),
        String(message).trim().slice(0, 3e3)
      ]
    );
    return res.json({
      ok: true,
      message: "Your inquiry has been received. Our support team will respond shortly."
    });
  })
);
router.get(
  "/auth/me",
  asyncHandler(async (req, res) => {
    if (!req.authUser) {
      return res.json({
        user: null,
        sessionExpiresAt: null,
        sessionTimeoutSeconds: USER_SESSION_TIMEOUT_SECONDS,
        sessionExpired: Boolean(req.userSessionExpired)
      });
    }
    const s = await getSettingsMap();
    const limit = req.authUser.plan === "premium" ? Number(s.premium_ai_limit || 100) : Number(s.free_ai_limit || 5);
    return res.json({
      user: {
        id: req.authUser.id,
        name: req.authUser.name,
        email: req.authUser.email,
        plan: req.authUser.plan,
        ai_credits_used: req.authUser.ai_credits_used,
        ai_credits_limit: limit,
        consent_given: Boolean(req.authUser.consent_given),
        created_at: req.authUser.created_at
      },
      sessionExpiresAt: req.userSessionExpiresAt || null,
      sessionTimeoutSeconds: USER_SESSION_TIMEOUT_SECONDS,
      sessionExpired: false
    });
  })
);
router.post(
  "/auth/session-ping",
  verifyCsrf,
  requireUser,
  asyncHandler(async (req, res) => {
    if (!req.userSessionId) {
      return res.status(401).json({ error: "Authentication required.", sessionExpired: true });
    }
    const expiresAt = await refreshSessionExpiry(
      req.userSessionId,
      SESSION_COOKIE,
      "user",
      req,
      res
    );
    return res.json({
      ok: true,
      sessionExpiresAt: expiresAt,
      sessionTimeoutSeconds: USER_SESSION_TIMEOUT_SECONDS
    });
  })
);
router.post(
  "/auth/register",
  rateLimit("auth", 20, 15 * 60 * 1e3),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { name, email, password, consentGiven } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: "Name, email, and password are required." });
    }
    if (!consentGiven) {
      return res.status(400).json({ error: "Please confirm your consent to store your biodata securely." });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters long." });
    }
    const existing = await dbGet("SELECT id FROM users WHERE email = ?", [normalizedEmail]);
    if (existing) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }
    const hash = await bcrypt.hash(String(password), 12);
    const result = await dbRun(
      "INSERT INTO users (name, email, password_hash, plan, consent_given) VALUES (?, ?, ?, ?, ?)",
      [String(name).trim().slice(0, 120), normalizedEmail, hash, "free", 1]
    );
    const userId = result.lastInsertId;
    const sessionExpiresAt = await createSession(userId, "user", req, res);
    await logUserActivity(userId, "user", "register", `Account registered (${normalizedEmail})`, req.ip || "");
    const s = await getSettingsMap();
    return res.status(201).json({
      user: {
        id: userId,
        name: String(name).trim().slice(0, 120),
        email: normalizedEmail,
        plan: "free",
        ai_credits_used: 0,
        ai_credits_limit: Number(s.free_ai_limit || 5),
        consent_given: true,
        created_at: (/* @__PURE__ */ new Date()).toISOString()
      },
      sessionExpiresAt,
      sessionTimeoutSeconds: USER_SESSION_TIMEOUT_SECONDS
    });
  })
);
router.post(
  "/auth/login",
  rateLimit("auth", 25, 15 * 60 * 1e3),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const row = await dbGet(
      "SELECT id, name, email, password_hash, plan, ai_credits_used, consent_given, created_at FROM users WHERE email = ?",
      [normalizedEmail]
    );
    if (!row) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    const ok = await bcrypt.compare(String(password), row.password_hash);
    if (!ok) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    const sessionExpiresAt = await createSession(row.id, "user", req, res);
    await logUserActivity(row.id, "user", "login", "Signed in to user panel", req.ip || "");
    const s = await getSettingsMap();
    const limit = row.plan === "premium" ? Number(s.premium_ai_limit || 100) : Number(s.free_ai_limit || 5);
    return res.json({
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        plan: row.plan,
        ai_credits_used: row.ai_credits_used,
        ai_credits_limit: limit,
        consent_given: Boolean(row.consent_given),
        created_at: row.created_at
      },
      sessionExpiresAt,
      sessionTimeoutSeconds: USER_SESSION_TIMEOUT_SECONDS
    });
  })
);
router.post(
  "/auth/logout",
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE];
    if (sid) {
      await dbRun("DELETE FROM sessions WHERE id = ?", [sid]);
    }
    const opts = getCookieOptions(req, true);
    res.clearCookie(SESSION_COOKIE, { path: "/", sameSite: opts.sameSite, secure: opts.secure });
    res.json({ ok: true });
  })
);
router.post(
  "/auth/forgot-password",
  rateLimit("auth", 10, 15 * 60 * 1e3),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { email } = req.body || {};
    if (!email || !isValidEmail(String(email))) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await dbGet("SELECT id FROM users WHERE email = ?", [normalizedEmail]);
    let previewToken;
    if (user) {
      const rawToken = crypto4.randomBytes(20).toString("hex");
      const tokenHash = crypto4.createHash("sha256").update(rawToken).digest("hex");
      const expiresAt = new Date(Date.now() + 30 * 60 * 1e3).toISOString();
      await dbRun("INSERT INTO password_resets (email, token_hash, expires_at) VALUES (?, ?, ?)", [
        normalizedEmail,
        tokenHash,
        expiresAt
      ]);
      if (process.env.NODE_ENV !== "production") {
        previewToken = rawToken;
      }
    }
    return res.json({
      ok: true,
      message: "If an account exists for that email, password reset instructions have been issued.",
      previewResetToken: previewToken
    });
  })
);
router.post(
  "/auth/reset-password",
  rateLimit("auth", 15, 15 * 60 * 1e3),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { email, token, newPassword } = req.body || {};
    if (!email || !token || !newPassword) {
      return res.status(400).json({ error: "Email, reset token, and new password are required." });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const tokenHash = crypto4.createHash("sha256").update(String(token).trim()).digest("hex");
    const resetRow = await dbGet(
      `SELECT id, expires_at, used FROM password_resets
       WHERE email = ? AND token_hash = ? ORDER BY id DESC LIMIT 1`,
      [normalizedEmail, tokenHash]
    );
    if (!resetRow || resetRow.used || new Date(resetRow.expires_at).getTime() <= Date.now()) {
      return res.status(400).json({ error: "Reset token is invalid or has expired." });
    }
    const newHash = await bcrypt.hash(String(newPassword), 12);
    await dbRun("UPDATE users SET password_hash = ?, updated_at = ? WHERE email = ?", [
      newHash,
      nowSql(),
      normalizedEmail
    ]);
    await dbRun("UPDATE password_resets SET used = 1 WHERE id = ?", [resetRow.id]);
    return res.json({ ok: true, message: "Password updated successfully. You may now sign in." });
  })
);
router.delete(
  "/account",
  verifyCsrf,
  requireUser,
  asyncHandler(async (req, res) => {
    const userId = req.authUser.id;
    const files = await listUserFiles(userId);
    for (const f of files) {
      await deleteUserFile(f.id, userId);
    }
    await dbRun("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'", [userId]);
    await dbRun("DELETE FROM users WHERE id = ?", [userId]);
    const opts = getCookieOptions(req, true);
    res.clearCookie(SESSION_COOKIE, { path: "/", sameSite: opts.sameSite, secure: opts.secure });
    return res.json({
      ok: true,
      message: "Your account and all saved biodata records have been permanently deleted."
    });
  })
);
router.post(
  "/files/upload",
  rateLimit("upload", 30, 10 * 60 * 1e3),
  verifyCsrf,
  requireUser,
  asyncHandler(async (req, res) => {
    const { originalName, mimeType, base64Data, category, biodataId } = req.body || {};
    if (!base64Data || typeof base64Data !== "string") {
      return res.status(400).json({ error: "File payload is required." });
    }
    let record;
    try {
      record = await saveValidatedUserUpload({
        userId: req.authUser.id,
        biodataId: biodataId ? Number(biodataId) : null,
        category: category === "document" ? "document" : "portrait",
        originalName: String(originalName || "portrait.jpg"),
        declaredMime: String(mimeType || ""),
        base64Payload: base64Data
      });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : "Invalid file upload."
      });
    }
    await logUserActivity(
      req.authUser.id,
      "user",
      "file_upload",
      `Uploaded ${record.file_category}: ${record.original_name} (${record.byte_size} bytes)`,
      req.ip || ""
    );
    return res.status(201).json({
      file: {
        id: record.id,
        url: `/api/files/${record.id}`,
        file_category: record.file_category,
        original_name: record.original_name,
        mime_type: record.mime_type,
        byte_size: record.byte_size,
        sha256: record.sha256,
        created_at: record.created_at
      }
    });
  })
);
router.get(
  "/files",
  requireUser,
  asyncHandler(async (req, res) => {
    const rows = await listUserFiles(req.authUser.id);
    return res.json({
      files: rows.map((r) => ({
        id: r.id,
        url: `/api/files/${r.id}`,
        file_category: r.file_category,
        original_name: r.original_name,
        mime_type: r.mime_type,
        byte_size: r.byte_size,
        sha256: r.sha256,
        created_at: r.created_at
      }))
    });
  })
);
router.get(
  "/files/:id",
  asyncHandler(async (req, res) => {
    const fileId = Number(req.params.id);
    if (!Number.isFinite(fileId) || fileId <= 0) {
      return res.status(400).json({ error: "Invalid file ID." });
    }
    const record = await getUserFileById(fileId);
    if (!record) {
      return res.status(404).json({ error: "File not found." });
    }
    let isAuthorized = Boolean(req.authUser && req.authUser.id === record.user_id);
    if (!isAuthorized) {
      const adminSid = req.cookies?.[ADMIN_COOKIE];
      if (adminSid) {
        const sess = await dbGet(
          `SELECT subject_id, expires_at FROM sessions WHERE id = ? AND subject_type = 'admin'`,
          [adminSid]
        );
        if (sess && new Date(sess.expires_at).getTime() > Date.now()) {
          isAuthorized = true;
        }
      }
    }
    if (!isAuthorized) {
      return res.status(403).json({ error: "Unauthorized access to private user file." });
    }
    const absPath = resolveUploadPathSafely(record.storage_rel_path);
    if (!fs5.existsSync(absPath)) {
      return res.status(404).json({ error: "Stored file missing on disk." });
    }
    const forceDownload = req.query.download === "1" || req.query.download === "true";
    res.setHeader("Content-Type", record.mime_type);
    res.setHeader("Content-Security-Policy", "default-src 'none'");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader(
      "Content-Disposition",
      `${forceDownload ? "attachment" : "inline"}; filename="${record.original_name.replace(/"/g, "")}"`
    );
    return res.sendFile(absPath);
  })
);
router.delete(
  "/files/:id",
  verifyCsrf,
  requireUser,
  asyncHandler(async (req, res) => {
    const fileId = Number(req.params.id);
    const deleted = await deleteUserFile(fileId, req.authUser.id);
    if (!deleted) {
      return res.status(404).json({ error: "File not found." });
    }
    await logUserActivity(req.authUser.id, "user", "file_delete", `Deleted file #${fileId}`, req.ip || "");
    return res.json({ ok: true });
  })
);
router.get(
  "/biodatas",
  requireUser,
  asyncHandler(async (req, res) => {
    const rows = await dbAll(
      `SELECT id, user_id, title, template_slug, language, data_json, created_at, updated_at
       FROM biodata_profiles WHERE user_id = ? ORDER BY updated_at DESC`,
      [req.authUser.id]
    );
    const biodatas = rows.map((r) => ({
      id: r.id,
      user_id: r.user_id,
      title: r.title,
      template_slug: r.template_slug,
      language: r.language,
      data: JSON.parse(r.data_json),
      created_at: r.created_at,
      updated_at: r.updated_at
    }));
    res.json({ biodatas });
  })
);
router.get(
  "/biodatas/:id",
  requireUser,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await dbGet(
      `SELECT id, user_id, title, template_slug, language, data_json, created_at, updated_at
       FROM biodata_profiles WHERE id = ? AND user_id = ?`,
      [id, req.authUser.id]
    );
    if (!row) {
      return res.status(404).json({ error: "Biodata profile not found." });
    }
    return res.json({
      biodata: {
        id: row.id,
        user_id: row.user_id,
        title: row.title,
        template_slug: row.template_slug,
        language: row.language,
        data: JSON.parse(row.data_json),
        created_at: row.created_at,
        updated_at: row.updated_at
      }
    });
  })
);
router.post(
  "/biodatas",
  verifyCsrf,
  requireUser,
  asyncHandler(async (req, res) => {
    const { title, templateSlug, language, data } = req.body || {};
    if (!data || typeof data !== "object") {
      return res.status(400).json({ error: "Biodata form data is required." });
    }
    const s = await getSettingsMap();
    const maxAllowed = req.authUser.plan === "premium" ? Number(s.premium_max_biodatas || 25) : Number(s.free_max_biodatas || 2);
    const countRow = await dbGet(
      "SELECT COUNT(*) as c FROM biodata_profiles WHERE user_id = ?",
      [req.authUser.id]
    );
    if (Number(countRow?.c || 0) >= maxAllowed) {
      return res.status(403).json({
        error: `Your ${req.authUser.plan} plan allows up to ${maxAllowed} saved biodata profiles. Upgrade to Premium for more.`
      });
    }
    const tpl = await dbGet("SELECT tier FROM templates WHERE slug = ?", [
      String(templateSlug || "classic-gold")
    ]);
    if (tpl && tpl.tier === "premium" && req.authUser.plan !== "premium") {
      return res.status(403).json({
        error: "This template requires a Premium membership. Select a Free template or upgrade."
      });
    }
    const safeTitle = String(title || data?.personal?.fullName || "Untitled Biodata").trim().slice(0, 140) || "Untitled Biodata";
    const safeLang = ["English", "Bengali", "Hindi"].includes(language) ? language : "English";
    const result = await dbRun(
      `INSERT INTO biodata_profiles (user_id, title, template_slug, language, data_json)
       VALUES (?, ?, ?, ?, ?)`,
      [
        req.authUser.id,
        safeTitle,
        String(templateSlug || "classic-gold"),
        safeLang,
        JSON.stringify(data)
      ]
    );
    const newId = result.lastInsertId;
    const created = await dbGet(
      `SELECT id, user_id, title, template_slug, language, data_json, created_at, updated_at
       FROM biodata_profiles WHERE id = ?`,
      [newId]
    );
    await logUserActivity(
      req.authUser.id,
      "user",
      "biodata_created",
      `Created biodata profile #${newId}: ${safeTitle}`,
      req.ip || ""
    );
    return res.status(201).json({
      biodata: {
        ...created,
        data: JSON.parse(created.data_json)
      }
    });
  })
);
router.put(
  "/biodatas/:id",
  verifyCsrf,
  requireUser,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await dbGet("SELECT id FROM biodata_profiles WHERE id = ? AND user_id = ?", [
      id,
      req.authUser.id
    ]);
    if (!existing) {
      return res.status(404).json({ error: "Biodata profile not found." });
    }
    const { title, templateSlug, language, data } = req.body || {};
    if (!data || typeof data !== "object") {
      return res.status(400).json({ error: "Biodata form data is required." });
    }
    const tpl = await dbGet("SELECT tier FROM templates WHERE slug = ?", [
      String(templateSlug || "classic-gold")
    ]);
    if (tpl && tpl.tier === "premium" && req.authUser.plan !== "premium") {
      return res.status(403).json({
        error: "This template requires a Premium membership. Select a Free template or upgrade."
      });
    }
    const safeTitle = String(title || data?.personal?.fullName || "Untitled Biodata").trim().slice(0, 140) || "Untitled Biodata";
    const safeLang = ["English", "Bengali", "Hindi"].includes(language) ? language : "English";
    await dbRun(
      `UPDATE biodata_profiles
       SET title = ?, template_slug = ?, language = ?, data_json = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        safeTitle,
        String(templateSlug || "classic-gold"),
        safeLang,
        JSON.stringify(data),
        nowSql(),
        id,
        req.authUser.id
      ]
    );
    const updated = await dbGet(
      `SELECT id, user_id, title, template_slug, language, data_json, created_at, updated_at
       FROM biodata_profiles WHERE id = ?`,
      [id]
    );
    return res.json({
      biodata: {
        ...updated,
        data: JSON.parse(updated.data_json)
      }
    });
  })
);
router.delete(
  "/biodatas/:id",
  verifyCsrf,
  requireUser,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const info = await dbRun("DELETE FROM biodata_profiles WHERE id = ? AND user_id = ?", [
      id,
      req.authUser.id
    ]);
    if (info.changes === 0) {
      return res.status(404).json({ error: "Biodata profile not found." });
    }
    await logUserActivity(req.authUser.id, "user", "biodata_deleted", `Deleted biodata #${id}`, req.ip || "");
    return res.json({ ok: true });
  })
);
router.post(
  "/ai/generate",
  rateLimit("ai", 15, 60 * 1e3),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { taskType, styleTone, language, sourceText, biodataContext, aiConsent } = req.body || {};
    if (!aiConsent) {
      return res.status(400).json({
        error: "Explicit user consent is required before sending biodata details to the AI assistant."
      });
    }
    const s = await getSettingsMap();
    const guestKey = String(req.ip || "guest").slice(0, 80);
    if (req.authUser) {
      const limit = req.authUser.plan === "premium" ? Number(s.premium_ai_limit || 100) : Number(s.free_ai_limit || 5);
      if (req.authUser.ai_credits_used >= limit) {
        return res.status(403).json({
          error: `You have reached your ${req.authUser.plan} plan AI credit limit (${limit}). Upgrade to Premium for expanded AI writing credits.`
        });
      }
    } else {
      const trialCount = await dbGet(
        `SELECT COUNT(*) as c FROM ai_usage
         WHERE user_id IS NULL AND guest_key = ? AND DATE(created_at) = DATE(?)`,
        [guestKey, todaySql()]
      );
      if (Number(trialCount?.c || 0) >= 3) {
        return res.status(403).json({
          error: "Guest AI trial limit (3 generations today) reached. Create a free account to continue."
        });
      }
    }
    try {
      const generatedText = await generateBiodataCopy({
        taskType: taskType || "about_me",
        styleTone: styleTone || "Elegant",
        language: language || "English",
        sourceText: typeof sourceText === "string" ? sourceText : "",
        biodataContext: typeof biodataContext === "object" ? biodataContext : void 0
      });
      await dbRun(
        "INSERT INTO ai_usage (user_id, guest_key, task_type, style_tone, language) VALUES (?, ?, ?, ?, ?)",
        [
          req.authUser ? req.authUser.id : null,
          req.authUser ? null : guestKey,
          String(taskType || "about_me"),
          String(styleTone || "Elegant"),
          String(language || "English")
        ]
      );
      let updatedCreditsUsed = 0;
      if (req.authUser) {
        await dbRun("UPDATE users SET ai_credits_used = ai_credits_used + 1 WHERE id = ?", [
          req.authUser.id
        ]);
        updatedCreditsUsed = req.authUser.ai_credits_used + 1;
      }
      return res.json({
        text: generatedText,
        creditsUsed: updatedCreditsUsed
      });
    } catch (err) {
      const statusCode = err instanceof AiServiceError ? err.statusCode : 503;
      const message = err instanceof Error ? err.message : "Unable to generate biodata copy right now.";
      return res.status(statusCode).json({ error: message });
    }
  })
);
router.post(
  "/payments/create-order",
  verifyCsrf,
  requireUser,
  asyncHandler(async (req, res) => {
    const { planCode } = req.body || {};
    if (!["premium_monthly", "premium_lifetime"].includes(planCode)) {
      return res.status(400).json({ error: "Invalid membership plan selected." });
    }
    const s = await getSettingsMap();
    const amountInr = planCode === "premium_lifetime" ? Number(s.premium_lifetime_price || 799) : Number(s.premium_monthly_price || 299);
    const amountPaise = Math.round(amountInr * 100);
    const currency = s.currency || "INR";
    const keyId = process.env.RAZORPAY_KEY_ID || "";
    const keySecret = process.env.RAZORPAY_KEY_SECRET || "";
    const isLiveConfigured = Boolean(keyId && keySecret && !keyId.startsWith("rzp_test_placeholder"));
    let razorpayOrderId = `order_test_${crypto4.randomBytes(8).toString("hex")}`;
    let testMode = true;
    if (isLiveConfigured) {
      try {
        const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
        const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
          method: "POST",
          headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            amount: amountPaise,
            currency,
            receipt: `cb_${req.authUser.id}_${Date.now()}`
          })
        });
        if (!rzpRes.ok) {
          const errBody = await rzpRes.text();
          return res.status(502).json({ error: `Razorpay order error: ${errBody}` });
        }
        const rzpData = await rzpRes.json();
        razorpayOrderId = rzpData.id;
        testMode = keyId.startsWith("rzp_test_");
      } catch {
        return res.status(502).json({ error: "Failed to connect to Razorpay gateway." });
      }
    }
    await dbRun(
      `INSERT INTO payments (user_id, razorpay_order_id, amount_paise, currency, plan_code, status, is_test_mode)
       VALUES (?, ?, ?, ?, ?, 'created', ?)`,
      [req.authUser.id, razorpayOrderId, amountPaise, currency, planCode, testMode ? 1 : 0]
    );
    return res.json({
      orderId: razorpayOrderId,
      amountPaise,
      currency,
      planCode,
      testMode,
      keyId: isLiveConfigured ? keyId : "rzp_test_sandbox"
    });
  })
);
router.post(
  "/payments/verify",
  verifyCsrf,
  requireUser,
  asyncHandler(async (req, res) => {
    const { orderId, paymentId, signature, simulateFailure } = req.body || {};
    if (!orderId) {
      return res.status(400).json({ error: "Order ID is required." });
    }
    const paymentRow = await dbGet("SELECT id, user_id, plan_code, is_test_mode FROM payments WHERE razorpay_order_id = ? AND user_id = ?", [
      orderId,
      req.authUser.id
    ]);
    if (!paymentRow) {
      return res.status(404).json({ error: "Payment order not found." });
    }
    if (simulateFailure) {
      await dbRun(`UPDATE payments SET status = 'failed', updated_at = ? WHERE id = ?`, [
        nowSql(),
        paymentRow.id
      ]);
      return res.status(400).json({ error: "Payment failed or was cancelled by the user." });
    }
    const secret = process.env.RAZORPAY_KEY_SECRET || "createbio_razorpay_test_secret";
    const isLiveSecret = Boolean(process.env.RAZORPAY_KEY_SECRET);
    if (isLiveSecret) {
      if (!paymentId || !signature) {
        return res.status(400).json({ error: "Missing Razorpay payment signature." });
      }
      const expected = crypto4.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
      if (expected !== signature) {
        await dbRun(`UPDATE payments SET status = 'failed', updated_at = ? WHERE id = ?`, [
          nowSql(),
          paymentRow.id
        ]);
        return res.status(400).json({ error: "Payment signature verification failed." });
      }
    }
    const finalPaymentId = paymentId || `pay_test_${crypto4.randomBytes(6).toString("hex")}`;
    const finalSignature = signature || crypto4.createHmac("sha256", secret).update(`${orderId}|${finalPaymentId}`).digest("hex");
    await dbRun(
      `UPDATE payments
       SET razorpay_payment_id = ?, razorpay_signature = ?, status = 'captured', updated_at = ?
       WHERE id = ?`,
      [finalPaymentId, finalSignature, nowSql(), paymentRow.id]
    );
    const expiresAt = paymentRow.plan_code === "premium_lifetime" ? null : new Date(Date.now() + 30 * 24 * 60 * 60 * 1e3).toISOString();
    await dbRun(
      `INSERT INTO subscriptions (user_id, plan_code, status, expires_at)
       VALUES (?, ?, 'active', ?)`,
      [req.authUser.id, paymentRow.plan_code, expiresAt]
    );
    await dbRun(`UPDATE users SET plan = 'premium', updated_at = ? WHERE id = ?`, [
      nowSql(),
      req.authUser.id
    ]);
    await logUserActivity(
      req.authUser.id,
      "user",
      "payment_captured",
      `Upgraded to ${paymentRow.plan_code} (${orderId})`,
      req.ip || ""
    );
    return res.json({
      ok: true,
      status: "captured",
      plan: "premium",
      testMode: Boolean(paymentRow.is_test_mode)
    });
  })
);
router.get(
  "/payments/history",
  requireUser,
  asyncHandler(async (req, res) => {
    const rows = await dbAll(
      `SELECT id, razorpay_order_id, razorpay_payment_id, amount_paise, currency, plan_code, status, is_test_mode, created_at
       FROM payments WHERE user_id = ? ORDER BY id DESC`,
      [req.authUser.id]
    );
    res.json({ payments: rows });
  })
);
router.get(
  "/admin/status",
  asyncHandler(async (_req, res) => {
    const row = await dbGet("SELECT COUNT(*) as c FROM admin_users");
    res.json({ needsSetup: Number(row?.c || 0) === 0 });
  })
);
router.post(
  "/admin/bootstrap",
  rateLimit("admin", 10, 15 * 60 * 1e3),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const countRow = await dbGet("SELECT COUNT(*) as c FROM admin_users");
    if (Number(countRow?.c || 0) > 0) {
      return res.status(403).json({
        error: "Administrator account already exists. Please sign in with your admin credentials."
      });
    }
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: "Name, email, and password are required." });
    }
    if (!isValidEmail(String(email))) {
      return res.status(400).json({ error: "Please provide a valid email address." });
    }
    if (String(password).length < 10) {
      return res.status(400).json({ error: "Administrator password must be at least 10 characters long." });
    }
    const hash = await bcrypt.hash(String(password), 12);
    const result = await dbRun(
      "INSERT INTO admin_users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
      [String(name).trim(), String(email).trim().toLowerCase(), hash, "super_admin"]
    );
    const adminId = result.lastInsertId;
    const sessionExpiresAt = await createSession(adminId, "admin", req, res);
    await logUserActivity(adminId, "admin", "admin_bootstrap", "Initial super_admin created", req.ip || "");
    return res.status(201).json({
      admin: {
        id: adminId,
        name: String(name).trim(),
        email: String(email).trim().toLowerCase(),
        role: "super_admin",
        twoFactorEnabled: false
      },
      sessionExpiresAt,
      sessionTimeoutSeconds: ADMIN_SESSION_TIMEOUT_SECONDS
    });
  })
);
router.post(
  "/admin/login",
  rateLimit("admin", 15, 15 * 60 * 1e3),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }
    const admin = await dbGet(
      "SELECT id, name, email, password_hash, role, totp_secret, totp_enabled FROM admin_users WHERE email = ?",
      [String(email).trim().toLowerCase()]
    );
    if (!admin) {
      return res.status(401).json({ error: "Invalid administrator credentials." });
    }
    const ok = await bcrypt.compare(String(password), admin.password_hash);
    if (!ok) {
      return res.status(401).json({ error: "Invalid administrator credentials." });
    }
    if (Boolean(admin.totp_enabled) && admin.totp_secret) {
      const challengeToken = await createSignedTimedPayload(
        { kind: "admin_2fa_challenge", adminId: admin.id },
        5 * 60 * 1e3
      );
      await logUserActivity(
        admin.id,
        "admin",
        "admin_2fa_challenge",
        "Password verified; awaiting 2FA authenticator code",
        req.ip || ""
      );
      return res.json({
        requires2FA: true,
        challengeToken,
        admin: {
          name: admin.name,
          email: admin.email
        }
      });
    }
    const sessionExpiresAt = await createSession(admin.id, "admin", req, res);
    await logUserActivity(admin.id, "admin", "admin_login", "Signed in to admin console", req.ip || "");
    return res.json({
      requires2FA: false,
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        twoFactorEnabled: false
      },
      sessionExpiresAt,
      sessionTimeoutSeconds: ADMIN_SESSION_TIMEOUT_SECONDS
    });
  })
);
router.post(
  "/admin/login/verify-2fa",
  rateLimit("admin-2fa", 12, 15 * 60 * 1e3),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { challengeToken, code } = req.body || {};
    if (!challengeToken || !code) {
      return res.status(400).json({ error: "Verification challenge and 2FA code are required." });
    }
    const payload = await verifySignedTimedPayload(String(challengeToken));
    if (!payload || payload.kind !== "admin_2fa_challenge" || !payload.adminId) {
      return res.status(401).json({
        error: "2FA login challenge expired or invalid. Please sign in with your password again."
      });
    }
    const admin = await dbGet(
      "SELECT id, name, email, role, totp_secret, totp_enabled, totp_backup_codes FROM admin_users WHERE id = ?",
      [payload.adminId]
    );
    if (!admin || !admin.totp_enabled || !admin.totp_secret) {
      return res.status(401).json({ error: "Administrator 2FA configuration not found." });
    }
    const rawCode = String(code).trim();
    let verifiedMethod = null;
    if (verifyTotpCode(admin.totp_secret, rawCode, 1)) {
      verifiedMethod = "totp";
    } else {
      const recovery = verifyAndConsumeRecoveryCode(admin.totp_backup_codes, rawCode);
      if (recovery.valid) {
        verifiedMethod = "recovery";
        await dbRun("UPDATE admin_users SET totp_backup_codes = ?, updated_at = ? WHERE id = ?", [
          recovery.remainingHashesJson,
          nowSql(),
          admin.id
        ]);
      }
    }
    if (!verifiedMethod) {
      await logUserActivity(
        admin.id,
        "admin",
        "admin_2fa_failed",
        "Invalid 2FA authenticator or recovery code submitted",
        req.ip || ""
      );
      return res.status(401).json({ error: "Invalid 2FA authenticator or recovery code." });
    }
    const sessionExpiresAt = await createSession(admin.id, "admin", req, res);
    await logUserActivity(
      admin.id,
      "admin",
      "admin_login_2fa",
      `Signed in to admin console with 2FA (${verifiedMethod})`,
      req.ip || ""
    );
    return res.json({
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        twoFactorEnabled: true
      },
      usedRecoveryCode: verifiedMethod === "recovery",
      sessionExpiresAt,
      sessionTimeoutSeconds: ADMIN_SESSION_TIMEOUT_SECONDS
    });
  })
);
router.post(
  "/admin/logout",
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const sid = req.cookies?.[ADMIN_COOKIE];
    if (sid) {
      await dbRun("DELETE FROM sessions WHERE id = ?", [sid]);
    }
    const opts = getCookieOptions(req, true, ADMIN_SESSION_TIMEOUT_MS);
    res.clearCookie(ADMIN_COOKIE, { path: "/", sameSite: opts.sameSite, secure: opts.secure });
    res.json({ ok: true });
  })
);
router.get("/admin/me", requireAdmin, (req, res) => {
  res.json({
    admin: req.authAdmin,
    sessionExpiresAt: req.adminSessionExpiresAt || null,
    sessionTimeoutSeconds: ADMIN_SESSION_TIMEOUT_SECONDS
  });
});
router.post(
  "/admin/session-ping",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (!req.adminSessionId) {
      return res.status(401).json({ error: "Administrator session expired.", sessionExpired: true });
    }
    const expiresAt = await refreshSessionExpiry(
      req.adminSessionId,
      ADMIN_COOKIE,
      "admin",
      req,
      res
    );
    return res.json({
      ok: true,
      sessionExpiresAt: expiresAt,
      sessionTimeoutSeconds: ADMIN_SESSION_TIMEOUT_SECONDS
    });
  })
);
router.get(
  "/admin/2fa/status",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const row = await dbGet(
      "SELECT totp_enabled, totp_backup_codes FROM admin_users WHERE id = ?",
      [req.authAdmin.id]
    );
    const recoveryRemaining = parseRecoveryHashes(row?.totp_backup_codes).length;
    res.json({
      enabled: Boolean(row?.totp_enabled),
      recoveryCodesRemaining: recoveryRemaining
    });
  })
);
router.post(
  "/admin/2fa/setup",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const secret = generateTotpSecret(20);
    const issuer = "CreateBio Admin";
    const otpauthUri = buildOtpAuthUri(req.authAdmin.email, secret, issuer);
    const setupToken = await createSignedTimedPayload(
      { kind: "admin_2fa_setup", adminId: req.authAdmin.id, secret },
      15 * 60 * 1e3
    );
    res.json({
      secret,
      otpauthUri,
      setupToken,
      issuer
    });
  })
);
router.post(
  "/admin/2fa/enable",
  rateLimit("admin-2fa", 12, 15 * 60 * 1e3),
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { setupToken, code, currentPassword } = req.body || {};
    if (!setupToken || !code || !currentPassword) {
      return res.status(400).json({
        error: "Current admin password, setup token, and 6-digit authenticator code are required."
      });
    }
    const adminRow = await dbGet(
      "SELECT id, password_hash FROM admin_users WHERE id = ?",
      [req.authAdmin.id]
    );
    if (!adminRow || !await bcrypt.compare(String(currentPassword), adminRow.password_hash)) {
      return res.status(401).json({ error: "Current administrator password is incorrect." });
    }
    const setupPayload = await verifySignedTimedPayload(String(setupToken));
    if (!setupPayload || setupPayload.kind !== "admin_2fa_setup" || setupPayload.adminId !== req.authAdmin.id || !setupPayload.secret) {
      return res.status(400).json({
        error: "2FA setup session expired or invalid. Please click Set Up 2FA again."
      });
    }
    if (!verifyTotpCode(setupPayload.secret, String(code), 1)) {
      return res.status(400).json({
        error: "The 6-digit authenticator code did not match. Verify your device clock and try again."
      });
    }
    const { plaintext, hashes } = generateRecoveryCodes(8);
    await dbRun(
      "UPDATE admin_users SET totp_secret = ?, totp_enabled = 1, totp_backup_codes = ?, updated_at = ? WHERE id = ?",
      [setupPayload.secret, JSON.stringify(hashes), nowSql(), req.authAdmin.id]
    );
    await logUserActivity(
      req.authAdmin.id,
      "admin",
      "admin_2fa_enabled",
      "Administrator enabled TOTP 2FA",
      req.ip || ""
    );
    return res.json({
      ok: true,
      enabled: true,
      recoveryCodes: plaintext,
      recoveryCodesRemaining: plaintext.length
    });
  })
);
router.post(
  "/admin/2fa/regenerate-recovery-codes",
  rateLimit("admin-2fa", 8, 15 * 60 * 1e3),
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { code } = req.body || {};
    const adminRow = await dbGet(
      "SELECT totp_enabled, totp_secret FROM admin_users WHERE id = ?",
      [req.authAdmin.id]
    );
    if (!adminRow?.totp_enabled || !adminRow.totp_secret) {
      return res.status(400).json({ error: "Two-factor authentication is not currently enabled." });
    }
    if (!verifyTotpCode(adminRow.totp_secret, String(code || ""), 1)) {
      return res.status(401).json({ error: "Valid 6-digit authenticator code required." });
    }
    const { plaintext, hashes } = generateRecoveryCodes(8);
    await dbRun("UPDATE admin_users SET totp_backup_codes = ?, updated_at = ? WHERE id = ?", [
      JSON.stringify(hashes),
      nowSql(),
      req.authAdmin.id
    ]);
    await logUserActivity(
      req.authAdmin.id,
      "admin",
      "admin_2fa_recovery_regenerated",
      "Regenerated admin 2FA recovery codes",
      req.ip || ""
    );
    return res.json({
      ok: true,
      recoveryCodes: plaintext,
      recoveryCodesRemaining: plaintext.length
    });
  })
);
router.post(
  "/admin/2fa/disable",
  rateLimit("admin-2fa", 8, 15 * 60 * 1e3),
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { currentPassword, code } = req.body || {};
    if (!currentPassword || !code) {
      return res.status(400).json({
        error: "Current admin password and 2FA code (or recovery code) are required to disable 2FA."
      });
    }
    const adminRow = await dbGet(
      "SELECT id, password_hash, totp_enabled, totp_secret, totp_backup_codes FROM admin_users WHERE id = ?",
      [req.authAdmin.id]
    );
    if (!adminRow || !await bcrypt.compare(String(currentPassword), adminRow.password_hash)) {
      return res.status(401).json({ error: "Current administrator password is incorrect." });
    }
    if (adminRow.totp_enabled && adminRow.totp_secret) {
      const validTotp = verifyTotpCode(adminRow.totp_secret, String(code), 1);
      const validRecovery = validTotp ? { valid: true } : verifyAndConsumeRecoveryCode(adminRow.totp_backup_codes, String(code));
      if (!validTotp && !validRecovery.valid) {
        return res.status(401).json({ error: "Invalid 2FA authenticator or recovery code." });
      }
    }
    await dbRun(
      "UPDATE admin_users SET totp_secret = NULL, totp_enabled = 0, totp_backup_codes = NULL, updated_at = ? WHERE id = ?",
      [nowSql(), req.authAdmin.id]
    );
    await logUserActivity(
      req.authAdmin.id,
      "admin",
      "admin_2fa_disabled",
      "Administrator disabled TOTP 2FA",
      req.ip || ""
    );
    return res.json({ ok: true, enabled: false });
  })
);
router.get(
  "/admin/dashboard",
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const totalUsers = Number((await dbGet("SELECT COUNT(*) as c FROM users"))?.c || 0);
    const totalBiodatas = Number(
      (await dbGet("SELECT COUNT(*) as c FROM biodata_profiles"))?.c || 0
    );
    const dailyBiodatas = Number(
      (await dbGet(
        "SELECT COUNT(*) as c FROM biodata_profiles WHERE DATE(created_at) = DATE(?)",
        [todaySql()]
      ))?.c || 0
    );
    const premiumMembers = Number(
      (await dbGet("SELECT COUNT(*) as c FROM users WHERE plan = 'premium'"))?.c || 0
    );
    const revenueRow = await dbGet(
      "SELECT COALESCE(SUM(amount_paise), 0) as total FROM payments WHERE status = 'captured'"
    );
    const totalAiRequests = Number(
      (await dbGet("SELECT COUNT(*) as c FROM ai_usage"))?.c || 0
    );
    const users = await dbAll(
      `SELECT u.id, u.name, u.email, u.plan, u.ai_credits_used, u.created_at,
              (SELECT COUNT(*) FROM biodata_profiles bp WHERE bp.user_id = u.id) as biodata_count
       FROM users u ORDER BY u.id DESC LIMIT 500`
    );
    const templates = await dbAll(
      `SELECT id, slug, name, category, tier, layout, is_active as isActive
       FROM templates ORDER BY id ASC`
    );
    const settings = await getSettingsMap();
    const faqs = await dbAll("SELECT id, question, answer, category, sort_order FROM faqs ORDER BY sort_order ASC");
    const ads = await dbAll(
      "SELECT id, slot_key, slot_name, ad_client, ad_slot_id, is_enabled FROM ad_placements"
    );
    const payments = await dbAll(
      `SELECT p.id, p.user_id, u.email as user_email, p.razorpay_order_id, p.razorpay_payment_id,
              p.amount_paise, p.currency, p.plan_code, p.status, p.is_test_mode, p.created_at
       FROM payments p LEFT JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 100`
    );
    const messages = await dbAll(
      "SELECT id, name, email, subject, message, status, created_at FROM contact_messages ORDER BY id DESC LIMIT 100"
    );
    res.json({
      stats: {
        totalUsers,
        totalBiodatas,
        dailyBiodatas,
        premiumMembers,
        revenuePaise: Number(revenueRow?.total || 0),
        totalAiRequests
      },
      users,
      templates,
      settings,
      faqs,
      ads,
      payments,
      messages
    });
  })
);
router.get(
  "/admin/backups",
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const overview = await getAdminBackupOverview();
    res.json(overview);
  })
);
router.post(
  "/admin/backups/run",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const type = ["full", "database", "uploads"].includes(req.body?.backupType) ? req.body.backupType : "full";
    const log = await runAutomatedBackup("manual", type);
    const overview = await getAdminBackupOverview();
    return res.status(log.status === "success" ? 201 : 500).json({
      ok: log.status === "success",
      log,
      ...overview
    });
  })
);
router.post(
  "/admin/backups/:id/verify",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await dbGet("SELECT * FROM backup_logs WHERE id = ?", [id]);
    if (!row || !row.archive_name) {
      return res.status(404).json({ error: "Backup record not found." });
    }
    const baseDir = getBackupsBaseDir();
    const resolved = path5.resolve(baseDir, path5.basename(row.archive_name));
    if (!resolved.startsWith(baseDir + path5.sep)) {
      return res.status(400).json({ error: "Invalid archive path." });
    }
    const check = verifyEncryptedBackupFileOnDisk(resolved);
    const checksumMatches = check.valid && (!row.sha256_checksum || check.sha256 === row.sha256_checksum);
    await dbRun("UPDATE backup_logs SET verified = ? WHERE id = ?", [checksumMatches ? 1 : 0, id]);
    return res.json({
      ok: checksumMatches,
      valid: checksumMatches,
      sha256: check.sha256,
      sizeBytes: check.sizeBytes,
      error: checksumMatches ? void 0 : check.error || "SHA-256 checksum mismatch."
    });
  })
);
router.get(
  "/admin/backups/:id/download",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await dbGet("SELECT * FROM backup_logs WHERE id = ?", [id]);
    if (!row || !row.archive_name) {
      return res.status(404).json({ error: "Backup archive not found." });
    }
    const baseDir = getBackupsBaseDir();
    const safeName = path5.basename(row.archive_name);
    const resolved = path5.resolve(baseDir, safeName);
    if (!resolved.startsWith(baseDir + path5.sep) || !fs5.existsSync(resolved)) {
      return res.status(404).json({ error: "Encrypted archive file not found on disk." });
    }
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
    return res.sendFile(resolved);
  })
);
router.post(
  "/admin/backups/alerts/acknowledge",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    await dbRun("UPDATE backup_logs SET alert_acknowledged = 1 WHERE status = 'failed'");
    return res.json({ ok: true });
  })
);
router.post(
  "/admin/integrity-check",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const report = await runDataIntegrityCheck();
    return res.json(report);
  })
);
router.post(
  "/admin/users",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { name, email, password, plan, aiCreditsUsed } = req.body || {};
    const cleanName = String(name || "").trim();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const rawPassword = String(password || "");
    const cleanPlan = plan === "premium" ? "premium" : "free";
    const credits = Math.max(0, Number(aiCreditsUsed || 0) || 0);
    if (!cleanName || !cleanEmail || !rawPassword) {
      return res.status(400).json({ error: "Name, email, and password are required." });
    }
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ error: "Please provide a valid email address." });
    }
    if (rawPassword.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters long." });
    }
    const existing = await dbGet("SELECT id FROM users WHERE email = ?", [cleanEmail]);
    if (existing) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }
    const hash = await bcrypt.hash(rawPassword, 12);
    const result = await dbRun(
      "INSERT INTO users (name, email, password_hash, plan, ai_credits_used, consent_given) VALUES (?, ?, ?, ?, ?, 1)",
      [cleanName, cleanEmail, hash, cleanPlan, credits]
    );
    const userId = result.lastInsertId;
    const created = await dbGet(
      `SELECT u.id, u.name, u.email, u.plan, u.ai_credits_used, u.created_at,
              0 as biodata_count
       FROM users u WHERE u.id = ?`,
      [userId]
    );
    await logUserActivity(userId, "admin", "admin_create_user", `Created user ${cleanEmail}`, req.ip || "");
    return res.status(201).json({ user: created });
  })
);
router.patch(
  "/admin/users/:id",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await dbGet(
      "SELECT id, email FROM users WHERE id = ?",
      [id]
    );
    if (!existing) {
      return res.status(404).json({ error: "User not found." });
    }
    const { name, email, plan, resetCredits, aiCreditsUsed, newPassword, revokeSessions } = req.body || {};
    if (typeof name === "string" && name.trim()) {
      await dbRun("UPDATE users SET name = ?, updated_at = ? WHERE id = ?", [
        name.trim(),
        nowSql(),
        id
      ]);
    }
    if (typeof email === "string" && email.trim()) {
      const cleanEmail = email.trim().toLowerCase();
      if (!isValidEmail(cleanEmail)) {
        return res.status(400).json({ error: "Please provide a valid email address." });
      }
      const conflict = await dbGet("SELECT id FROM users WHERE email = ? AND id != ?", [
        cleanEmail,
        id
      ]);
      if (conflict) {
        return res.status(409).json({ error: "Another user already uses this email address." });
      }
      await dbRun("UPDATE users SET email = ?, updated_at = ? WHERE id = ?", [
        cleanEmail,
        nowSql(),
        id
      ]);
    }
    if (plan && ["free", "premium"].includes(plan)) {
      await dbRun("UPDATE users SET plan = ?, updated_at = ? WHERE id = ?", [plan, nowSql(), id]);
    }
    if (resetCredits) {
      await dbRun("UPDATE users SET ai_credits_used = 0, updated_at = ? WHERE id = ?", [nowSql(), id]);
    } else if (typeof aiCreditsUsed === "number" && !Number.isNaN(aiCreditsUsed)) {
      await dbRun("UPDATE users SET ai_credits_used = ?, updated_at = ? WHERE id = ?", [
        Math.max(0, Math.floor(aiCreditsUsed)),
        nowSql(),
        id
      ]);
    }
    if (typeof newPassword === "string" && newPassword.length > 0) {
      if (newPassword.length < 8) {
        return res.status(400).json({ error: "New password must be at least 8 characters long." });
      }
      const hash = await bcrypt.hash(newPassword, 12);
      await dbRun("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", [
        hash,
        nowSql(),
        id
      ]);
      await dbRun("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'", [id]);
    } else if (revokeSessions) {
      await dbRun("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'", [id]);
    }
    const updated = await dbGet(
      `SELECT u.id, u.name, u.email, u.plan, u.ai_credits_used, u.created_at,
              (SELECT COUNT(*) FROM biodata_profiles bp WHERE bp.user_id = u.id) as biodata_count
       FROM users u WHERE u.id = ?`,
      [id]
    );
    return res.json({ ok: true, user: updated });
  })
);
router.delete(
  "/admin/users/:id",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await dbGet("SELECT id FROM users WHERE id = ?", [id]);
    if (!existing) {
      return res.status(404).json({ error: "User not found." });
    }
    const files = await listUserFiles(id);
    for (const f of files) {
      await deleteUserFile(f.id, id);
    }
    await dbRun("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'", [id]);
    await dbRun("DELETE FROM users WHERE id = ?", [id]);
    return res.json({ ok: true });
  })
);
router.patch(
  "/admin/templates/:id",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const { tier, isActive } = req.body || {};
    if (tier && ["free", "premium"].includes(tier)) {
      await dbRun("UPDATE templates SET tier = ?, updated_at = ? WHERE id = ?", [
        tier,
        nowSql(),
        id
      ]);
    }
    if (typeof isActive === "boolean") {
      await dbRun("UPDATE templates SET is_active = ?, updated_at = ? WHERE id = ?", [
        isActive ? 1 : 0,
        nowSql(),
        id
      ]);
    }
    return res.json({ ok: true });
  })
);
router.put(
  "/admin/settings",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const updates = req.body || {};
    const allowedKeys = /* @__PURE__ */ new Set([
      "site_name",
      "tagline",
      "hero_headline",
      "hero_subheadline",
      "currency",
      "currency_symbol",
      "free_price",
      "premium_monthly_price",
      "premium_lifetime_price",
      "free_ai_limit",
      "premium_ai_limit",
      "free_max_biodatas",
      "premium_max_biodatas",
      "adsense_global_enabled",
      "adsense_publisher_id",
      "ga_enabled",
      "ga_measurement_id",
      "gsc_verification_code",
      "gsc_html_file_token",
      "razorpay_mode",
      "support_email",
      "whatsapp_enabled",
      "whatsapp_number",
      "whatsapp_message"
    ]);
    for (const [k, rawVal] of Object.entries(updates)) {
      if (!allowedKeys.has(k)) continue;
      let val = String(rawVal ?? "").trim();
      if (k === "whatsapp_number") {
        val = val.replace(/\D/g, "");
        if (val && (val.length < 7 || val.length > 15)) {
          return res.status(400).json({
            error: "WhatsApp number must include country code (7 to 15 digits, e.g. 919876543210)."
          });
        }
      }
      if (k === "whatsapp_enabled") {
        val = val === "0" ? "0" : "1";
      }
      if (k === "whatsapp_message") {
        val = val.slice(0, 300);
      }
      if (k === "ga_measurement_id" && val) {
        val = val.toUpperCase().replace(/[^A-Z0-9-]/g, "");
        if (!/^(G|GT|AW)-[A-Z0-9]{4,20}$/.test(val)) {
          return res.status(400).json({
            error: "Invalid Google Analytics Measurement ID format (expected e.g. G-XXXXXXXXXX)."
          });
        }
      }
      if (k === "gsc_verification_code" && val) {
        const metaMatch = /content\s*=\s*["']([^"']+)["']/i.exec(val);
        if (metaMatch) val = metaMatch[1].trim();
        val = val.replace(/^google-site-verification=/i, "").replace(/[^A-Za-z0-9._-]/g, "");
      }
      if (k === "gsc_html_file_token" && val) {
        val = val.replace(/^.*\/+/, "").replace(/^google/i, "").replace(/\.html$/i, "");
        val = val.replace(/[^A-Za-z0-9_-]/g, "");
      }
      await upsertSetting(k, val);
    }
    return res.json({ ok: true });
  })
);
router.post(
  "/admin/faqs",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { question, answer, category, sort_order } = req.body || {};
    if (!question || !answer) {
      return res.status(400).json({ error: "Question and answer are required." });
    }
    const result = await dbRun(
      "INSERT INTO faqs (question, answer, category, sort_order) VALUES (?, ?, ?, ?)",
      [String(question), String(answer), String(category || "General"), Number(sort_order || 10)]
    );
    return res.status(201).json({ id: result.lastInsertId });
  })
);
router.delete(
  "/admin/faqs/:id",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    await dbRun("DELETE FROM faqs WHERE id = ?", [Number(req.params.id)]);
    return res.json({ ok: true });
  })
);
router.patch(
  "/admin/ads/:id",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { is_enabled, ad_client, ad_slot_id } = req.body || {};
    await dbRun(
      `UPDATE ad_placements
       SET is_enabled = ?, ad_client = ?, ad_slot_id = ?, updated_at = ?
       WHERE id = ?`,
      [is_enabled ? 1 : 0, String(ad_client || ""), String(ad_slot_id || ""), nowSql(), id]
    );
    return res.json({ ok: true });
  })
);
router.patch(
  "/admin/payments/:id",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body || {};
    if (!["captured", "failed", "refunded"].includes(status)) {
      return res.status(400).json({ error: "Invalid payment status." });
    }
    await dbRun("UPDATE payments SET status = ?, updated_at = ? WHERE id = ?", [
      status,
      nowSql(),
      id
    ]);
    if (status === "refunded") {
      const p = await dbGet("SELECT user_id FROM payments WHERE id = ?", [id]);
      if (p) {
        await dbRun("UPDATE users SET plan = 'free', updated_at = ? WHERE id = ?", [
          nowSql(),
          p.user_id
        ]);
      }
    }
    return res.json({ ok: true });
  })
);
router.patch(
  "/admin/messages/:id",
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body || {};
    if (!["new", "reviewed", "resolved"].includes(status)) {
      return res.status(400).json({ error: "Invalid status." });
    }
    await dbRun("UPDATE contact_messages SET status = ? WHERE id = ?", [status, id]);
    return res.json({ ok: true });
  })
);
var routes_default = router;

// server.ts
var PORT = Number(process.env.PORT) || 3e3;
async function startServer() {
  await initDatabase();
  await recordDeploymentEvent();
  startBackupScheduler();
  const app = express2();
  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  app.use(express2.json({ limit: "18mb" }));
  app.use(cookieParser());
  app.get("/robots.txt", (req, res) => {
    const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get("host")}`;
    const privateDisallows = [
      "Disallow: /api/",
      "Disallow: /dashboard",
      "Disallow: /my-biodatas",
      "Disallow: /edit-biodata/",
      "Disallow: /admin"
    ];
    const bots = [
      "Googlebot",
      "Bingbot",
      "GPTBot",
      "OAI-SearchBot",
      "ChatGPT-User",
      "ClaudeBot",
      "PerplexityBot",
      "Google-Extended"
    ];
    const lines = [
      "User-agent: *",
      "Content-Signal: search=yes, ai-input=yes, ai-train=no",
      "Allow: /",
      ...privateDisallows,
      "",
      ...bots.flatMap((bot) => [`User-agent: ${bot}`, "Allow: /", ...privateDisallows, ""]),
      `Sitemap: ${baseUrl}/sitemap.xml`
    ];
    res.type("text/plain").send(lines.join("\n"));
  });
  const getBaseUrl = (req) => (process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
  const buildMcpTools = () => [
    {
      name: "list_biodata_templates",
      description: "List and filter CreateBio A4 HTML/CSS biodata templates by category or plan tier (free/premium).",
      inputSchema: {
        type: "object",
        properties: {
          category: { type: "string", description: "Optional category name filter." },
          tier: { type: "string", enum: ["all", "free", "premium"] }
        }
      }
    },
    {
      name: "get_biodata_services",
      description: "List CreateBio creation modes (Modern Simple Biodata, Job Biodata Maker, Full 5-Step Builder), supported scripts, and entry URLs.",
      inputSchema: {
        type: "object",
        properties: {}
      }
    },
    {
      name: "get_pricing_and_faq",
      description: "Retrieve CreateBio membership pricing plans and common FAQs.",
      inputSchema: {
        type: "object",
        properties: {}
      }
    }
  ];
  app.get("/.well-known/mcp/server-card.json", (req, res) => {
    const baseUrl = getBaseUrl(req);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.type("application/json; charset=utf-8").json({
      serverInfo: {
        name: "createbio-store",
        title: "CreateBio MCP Server",
        version: "1.0.0",
        description: "Model Context Protocol server for CreateBio (createbio.store) exposing A4 biodata templates, creation services, and pricing metadata."
      },
      name: "createbio-store",
      version: "1.0.0",
      protocolVersion: "2025-03-26",
      endpoint: `${baseUrl}/api/mcp`,
      transport: {
        type: "streamable-http",
        endpoint: `${baseUrl}/api/mcp`
      },
      documentationUrl: `${baseUrl}/llms.txt`,
      homepage: `${baseUrl}/`,
      authentication: {
        required: false
      },
      capabilities: {
        tools: { listChanged: false },
        resources: { subscribe: false, listChanged: false },
        prompts: { listChanged: false }
      },
      tools: buildMcpTools()
    });
  });
  app.post("/api/mcp", (req, res) => {
    const baseUrl = getBaseUrl(req);
    const body = req.body;
    const id = body?.id ?? null;
    const method = body?.method || "";
    if (method === "initialize") {
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2025-03-26",
          serverInfo: { name: "createbio-store", version: "1.0.0" },
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false }
          }
        }
      });
    }
    if (method === "notifications/initialized") {
      return res.status(204).end();
    }
    if (method === "ping") {
      return res.json({ jsonrpc: "2.0", id, result: {} });
    }
    if (method === "tools/list") {
      return res.json({
        jsonrpc: "2.0",
        id,
        result: { tools: buildMcpTools() }
      });
    }
    if (method === "tools/call") {
      const params = body?.params || {};
      const toolName = String(params.name || "");
      const args = params.arguments || {};
      if (toolName === "list_biodata_templates") {
        const category = typeof args.category === "string" ? args.category.trim().toLowerCase() : "";
        const tier = typeof args.tier === "string" ? args.tier.trim().toLowerCase() : "all";
        const matched = BIODATA_TEMPLATES.filter((t) => {
          const catMatch = !category || t.category.toLowerCase().includes(category) || t.name.toLowerCase().includes(category);
          const tierMatch = tier === "all" || tier === "free" && t.tier === "free" || tier === "premium" && t.tier === "premium";
          return catMatch && tierMatch;
        }).map((t) => ({
          id: t.id,
          name: t.name,
          slug: t.slug,
          category: t.category,
          tier: t.tier,
          url: `${baseUrl}/templates/${t.slug}`
        }));
        return res.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify({ count: matched.length, templates: matched }, null, 2) }]
          }
        });
      }
      if (toolName === "get_biodata_services") {
        return res.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    brand: "CreateBio",
                    website: `${baseUrl}/`,
                    supportEmail: "support@createbio.store",
                    languages: ["English", "Bengali", "Hindi"],
                    services: [
                      { name: "Modern Simple Biodata", url: `${baseUrl}/simple-biodata` },
                      { name: "Job Biodata Maker", url: `${baseUrl}/job-biodata` },
                      { name: "Full 5-Step Biodata Builder", url: `${baseUrl}/create` },
                      { name: "AI Biodata Writer", url: `${baseUrl}/ai-writer` }
                    ]
                  },
                  null,
                  2
                )
              }
            ]
          }
        });
      }
      if (toolName === "get_pricing_and_faq") {
        return res.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    pricing: [
                      { plan: "Free", priceINR: 0, summary: "Free templates, Simple Biodata, Job Biodata PDF export" },
                      { plan: "Premium", priceRangeINR: "299-799", summary: "All 20 templates and expanded AI writer credits" }
                    ],
                    pricingUrl: `${baseUrl}/pricing`,
                    faqUrl: `${baseUrl}/faq`
                  },
                  null,
                  2
                )
              }
            ]
          }
        });
      }
      return res.json({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unknown tool: ${toolName}` }
      });
    }
    if (method === "resources/list") {
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          resources: [
            { uri: `${baseUrl}/llms.txt`, name: "CreateBio LLMs Index", mimeType: "text/plain" },
            { uri: `${baseUrl}/sitemap.xml`, name: "CreateBio XML Sitemap", mimeType: "application/xml" }
          ]
        }
      });
    }
    return res.json({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Unsupported MCP method: ${method}` }
    });
  });
  app.get("/llms.txt", (req, res) => {
    const baseUrl = getBaseUrl(req);
    res.type("text/plain; charset=utf-8").send(
      [
        "# CreateBio (createbio.store)",
        "",
        "> Versatile A4 biodata creation studio for personal, job, career, and family biodatas in English, Bengali, and Hindi, featuring live HTML/CSS templates, server-side AI writing assistance, and instant high-resolution PDF export.",
        "",
        "## Core Services",
        `- [Modern Simple Biodata](${baseUrl}/simple-biodata): Express single-screen creator for personal, career, and family A4 biodatas.`,
        `- [Job Biodata Maker](${baseUrl}/job-biodata): Dedicated career & employment biodata builder with qualification tables, experience rows, skills, AI career objective generator, and formal declaration.`,
        `- [Full 5-Step Biodata Builder](${baseUrl}/create): Guided multi-step studio covering personal, education, career, family, lifestyle, and preferences across 20 templates.`,
        `- [AI Biodata Writer](${baseUrl}/ai-writer): Fact-grounded multilingual writing assistant supporting English, Bengali, and Hindi.`,
        `- [Template Gallery](${baseUrl}/templates): 20 customizable Free and Premium A4 HTML/CSS biodata templates.`,
        "",
        "## Information, Contact & Legal",
        `- [Pricing](${baseUrl}/pricing): Transparent Free and Premium membership plans.`,
        `- [About CreateBio](${baseUrl}/about): Brand architecture, privacy standards, and multilingual typography.`,
        `- [FAQ](${baseUrl}/faq): Answers regarding PDF export, Bengali/Hindi script rendering, AI privacy, and deployment.`,
        `- [Contact Us](${baseUrl}/contact): Customer support inquiries or email [support@createbio.store](mailto:support@createbio.store).`,
        `- [Privacy Policy](${baseUrl}/privacy-policy): Data handling, portrait storage, and privacy commitments.`,
        `- [Terms & Conditions](${baseUrl}/terms-and-conditions): Platform usage terms and licensing.`,
        `- [Refund Policy](${baseUrl}/refund-policy): Membership billing and refund policy.`,
        "",
        "## Machine-Readable Endpoints",
        `- [MCP Server Card](${baseUrl}/.well-known/mcp/server-card.json): Model Context Protocol server capabilities and HTTP endpoint metadata.`,
        `- [XML Sitemap](${baseUrl}/sitemap.xml): Canonical URL index with last-modified dates.`
      ].join("\n")
    );
  });
  app.get("/sitemap.xml", (req, res) => {
    const baseUrl = getBaseUrl(req);
    const lastmod = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const staticPaths = [
      "/",
      "/simple-biodata",
      "/job-biodata",
      "/create",
      "/templates",
      "/ai-writer",
      "/pricing",
      "/about",
      "/contact",
      "/faq",
      "/privacy-policy",
      "/terms-and-conditions",
      "/refund-policy"
    ];
    const templatePaths = BIODATA_TEMPLATES.map((t) => `/templates/${t.slug}`);
    const allPaths = [...staticPaths, ...templatePaths];
    const urls = allPaths.map(
      (p) => `  <url>
    <loc>${baseUrl}${p}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${p === "/" ? "1.0" : p.startsWith("/templates/") ? "0.7" : "0.8"}</priority>
  </url>`
    ).join("\n");
    res.type("application/xml").send(
      `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`
    );
  });
  app.use("/api", routes_default);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });
  app.use(
    (err, req, res, next) => {
      if (req.path.startsWith("/api")) {
        const message = err instanceof Error ? err.message : "Internal server error.";
        return res.status(500).json({ error: message });
      }
      return next(err);
    }
  );
  const validStaticRoutes = /* @__PURE__ */ new Set([
    "/",
    "/simple-biodata",
    "/job-biodata",
    "/create",
    "/templates",
    "/ai-writer",
    "/pricing",
    "/login",
    "/register",
    "/dashboard",
    "/my-biodatas",
    "/about",
    "/contact",
    "/faq",
    "/privacy-policy",
    "/terms-and-conditions",
    "/refund-policy",
    "/admin",
    "/admin/login"
  ]);
  const validTemplateSlugs = new Set(BIODATA_TEMPLATES.map((t) => t.slug));
  const isKnownSpaRoute = (reqPath) => {
    if (validStaticRoutes.has(reqPath)) return true;
    if (reqPath.startsWith("/templates/")) {
      const slug = reqPath.slice("/templates/".length);
      return validTemplateSlugs.has(slug);
    }
    if (/^\/edit-biodata\/\d+$/.test(reqPath)) return true;
    return false;
  };
  const wantsMarkdownResponse = (req) => {
    const acceptHeader = String(req.headers.accept || "").toLowerCase();
    if (!acceptHeader.includes("text/markdown") && !acceptHeader.includes("text/x-markdown")) {
      return false;
    }
    const getQ = (mime) => {
      const parts = acceptHeader.split(",").map((s) => s.trim());
      for (const part of parts) {
        if (part.startsWith(mime)) {
          const match = /;q=([0-9.]+)/.exec(part);
          return match ? parseFloat(match[1]) : 1;
        }
      }
      return 0;
    };
    const mdQ = Math.max(getQ("text/markdown"), getQ("text/x-markdown"));
    const htmlQ = getQ("text/html");
    return mdQ > 0 && mdQ >= htmlQ;
  };
  const emitAgentDiscoveryHeaders = (res, baseUrl, canonical) => {
    res.setHeader("Vary", "Accept");
    res.setHeader(
      "Link",
      [
        `<${baseUrl}/llms.txt>; rel="alternate"; type="text/plain"; title="LLMs Index"`,
        `<${canonical}>; rel="alternate"; type="text/markdown"; title="Markdown Representation"`,
        `<${baseUrl}/.well-known/mcp/server-card.json>; rel="service-desc"; type="application/json"; title="MCP Server Card"`
      ].join(", ")
    );
  };
  const routeMeta = {
    "/": {
      title: "CreateBio \u2014 Personal, Job & Family Biodata Maker",
      description: "Create print-ready personal, job, career, and family A4 biodatas in minutes with 20+ templates, multilingual AI writing in English, Bengali & Hindi, and PDF export."
    },
    "/simple-biodata": {
      title: "Modern Simple Biodata Creator \u2014 CreateBio",
      description: "Create a clean, modern, single-page personal, career, or family A4 biodata in seconds with live preview, AI bio polish, and instant PDF download."
    },
    "/job-biodata": {
      title: "Job Biodata Maker Online \u2014 CreateBio",
      description: "Build an executive A4 job biodata with structured qualification tables, work experience, skills, AI career objective generator, and formal declaration."
    },
    "/create": {
      title: "Full 5-Step Biodata Builder \u2014 CreateBio",
      description: "Build your complete biodata step-by-step with live A4 preview, portrait cropping, AI writing assistant, and instant PDF download."
    },
    "/templates": {
      title: "20+ A4 Biodata Templates \u2014 CreateBio",
      description: "Explore 20 customizable Free and Premium A4 biodata templates spanning modern minimalist, classic gold, royal, floral, and cultural designs."
    },
    "/ai-writer": {
      title: "AI Biodata Writing Assistant \u2014 CreateBio",
      description: "Compose dignified biodata introductions, family backgrounds, and career summaries in English, Bengali, and Hindi using verified facts only."
    },
    "/pricing": {
      title: "Plans & Pricing \u2014 CreateBio",
      description: "Start creating and downloading A4 biodatas for free or upgrade for all 20 templates and expanded AI writing credits."
    },
    "/about": {
      title: "About CreateBio \u2014 createbio.store",
      description: "Learn about CreateBio, our privacy-first A4 biodata design system, and multilingual script support across English, Bengali, and Hindi."
    },
    "/contact": {
      title: "Contact Support \u2014 CreateBio",
      description: "Get support or ask questions about CreateBio via email at support@createbio.store."
    },
    "/faq": {
      title: "Frequently Asked Questions \u2014 CreateBio",
      description: "Answers to common questions about A4 PDF export, Bengali and Hindi fonts, AI writing assistant privacy, and templates."
    },
    "/privacy-policy": {
      title: "Privacy Policy \u2014 CreateBio",
      description: "How CreateBio protects your personal biodata details, portraits, and privacy."
    },
    "/terms-and-conditions": {
      title: "Terms & Conditions \u2014 CreateBio",
      description: "Terms of use and service guidelines for CreateBio (createbio.store)."
    },
    "/refund-policy": {
      title: "Refund Policy \u2014 CreateBio",
      description: "Refund and cancellation terms for CreateBio membership plans."
    }
  };
  const buildMarkdownForRoute = (reqPath, baseUrl) => {
    const meta = routeMeta[reqPath];
    if (reqPath.startsWith("/templates/")) {
      const slug = reqPath.slice("/templates/".length);
      const tpl = BIODATA_TEMPLATES.find((t) => t.slug === slug);
      if (tpl) {
        return [
          `# ${tpl.name} \u2014 A4 Biodata Template`,
          "",
          `> Category: ${tpl.category} | Access: ${tpl.tier === "premium" ? "Premium" : "Free"}`,
          "",
          `${tpl.description}`,
          "",
          `- [Use this template in Builder](${baseUrl}/create)`,
          `- [All 20 Templates](${baseUrl}/templates)`,
          `- [Contact Support](mailto:support@createbio.store)`
        ].join("\n");
      }
    }
    if (reqPath === "/job-biodata") {
      return [
        "# Job Biodata Maker Online \u2014 CreateBio",
        "",
        "> Build an executive A4 job biodata with structured academic qualification tables, experience history, skills, AI career objective generator, and formal declaration.",
        "",
        `- Open Studio: ${baseUrl}/job-biodata`,
        `- Templates: ${baseUrl}/templates`,
        `- Support: [support@createbio.store](mailto:support@createbio.store)`
      ].join("\n");
    }
    if (reqPath === "/simple-biodata") {
      return [
        "# Modern Simple Biodata Creator \u2014 CreateBio",
        "",
        "> Express single-screen composer for Personal, Career, and Family A4 biodatas with instant AI polish and PDF export.",
        "",
        `- Open Studio: ${baseUrl}/simple-biodata`,
        `- Full Builder: ${baseUrl}/create`,
        `- Support: [support@createbio.store](mailto:support@createbio.store)`
      ].join("\n");
    }
    return [
      `# ${meta?.title || "CreateBio \u2014 Personal, Job & Family Biodata Maker"}`,
      "",
      `> ${meta?.description || "Create print-ready personal, job, career, and family A4 biodatas in minutes with 20+ templates, multilingual AI writing in English, Bengali & Hindi, and instant PDF export."}`,
      "",
      "## Biodata Creation Services",
      `- [Modern Simple Biodata](${baseUrl}/simple-biodata): Clean single-screen A4 composer for Personal, Career, or Family biodatas.`,
      `- [Job Biodata Maker](${baseUrl}/job-biodata): Executive employment biodata builder with qualification table, experience log, and formal declaration.`,
      `- [Full 5-Step Biodata Builder](${baseUrl}/create): Comprehensive guided builder across 20 A4 HTML/CSS templates.`,
      `- [AI Biodata Writing Assistant](${baseUrl}/ai-writer): Fact-grounded multilingual writer for English, Bengali, and Hindi.`,
      `- [20+ A4 Biodata Templates](${baseUrl}/templates): Browse Free and Premium templates.`,
      "",
      "## About, Pricing & Legal",
      `- [Plans & Pricing](${baseUrl}/pricing)`,
      `- [About CreateBio](${baseUrl}/about)`,
      `- [Frequently Asked Questions](${baseUrl}/faq)`,
      `- [Contact Us](${baseUrl}/contact) \u2014 [support@createbio.store](mailto:support@createbio.store)`,
      `- [Privacy Policy](${baseUrl}/privacy-policy)`,
      `- [Terms & Conditions](${baseUrl}/terms-and-conditions)`,
      `- [Refund Policy](${baseUrl}/refund-policy)`,
      "",
      "## Agent Endpoints",
      `- [llms.txt](${baseUrl}/llms.txt)`,
      `- [MCP Server Card](${baseUrl}/.well-known/mcp/server-card.json)`,
      `- [Sitemap](${baseUrl}/sitemap.xml)`
    ].join("\n");
  };
  const getGoogleIntegrationsConfig = async () => {
    const s = await getSettingsMap();
    const rawGaId = (s.ga_measurement_id || process.env.GA_MEASUREMENT_ID || "G-QZXZEYDCM3").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
    const gaId = /^(G|GT|AW)-[A-Z0-9]{4,20}$/.test(rawGaId) ? rawGaId : "";
    const gaEnabled = s.ga_enabled !== void 0 ? s.ga_enabled === "1" : true;
    let gscCode = (s.gsc_verification_code || process.env.GSC_VERIFICATION_CODE || "EJFxlagt7XP9E0DbvBeJtDR5T-KKZmH9sT3pdAImmoQ").trim();
    const metaMatch = /content\s*=\s*["']([^"']+)["']/i.exec(gscCode);
    if (metaMatch) gscCode = metaMatch[1].trim();
    gscCode = gscCode.replace(/^google-site-verification=/i, "").replace(/[^A-Za-z0-9._-]/g, "");
    const rawFileToken = (s.gsc_html_file_token || process.env.GSC_HTML_FILE_TOKEN || "").trim().replace(/^.*\/+/, "").replace(/^google/i, "").replace(/\.html$/i, "").replace(/[^A-Za-z0-9_-]/g, "");
    return { gaId, gaEnabled, gscCode, gscHtmlToken: rawFileToken };
  };
  const injectGoogleTags = async (html) => {
    const { gaId, gaEnabled, gscCode } = await getGoogleIntegrationsConfig();
    const snippets = [];
    if (gscCode && !html.includes('name="google-site-verification"')) {
      snippets.push(`<meta name="google-site-verification" content="${gscCode}" />`);
    }
    if (gaEnabled && gaId && !html.includes(`data-ga-id="${gaId}"`)) {
      snippets.push(
        `<script async src="https://www.googletagmanager.com/gtag/js?id=${gaId}" data-ga-id="${gaId}"></script>`,
        `<script>window.__CB_GA_SERVER_ID="${gaId}";window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');</script>`
      );
    }
    if (snippets.length === 0) return html;
    return html.replace("</head>", `    ${snippets.join("\n    ")}
  </head>`);
  };
  app.get(/^\/google([A-Za-z0-9_-]{6,64})\.html$/, async (req, res, next) => {
    const { gscHtmlToken } = await getGoogleIntegrationsConfig();
    const requestedToken = req.params[0];
    if (gscHtmlToken && requestedToken === gscHtmlToken) {
      return res.status(200).type("text/html; charset=utf-8").send(`google-site-verification: google${requestedToken}.html`);
    }
    return next();
  });
  const isProd = process.env.NODE_ENV === "production" || import.meta.url.endsWith("server.js");
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(async (req, res, next) => {
      if ((req.method === "GET" || req.method === "HEAD") && !req.path.startsWith("/api") && !req.path.startsWith("/src/") && !req.path.startsWith("/assets/") && !req.path.startsWith("/@") && !req.path.startsWith("/node_modules/") && !req.path.startsWith("/.well-known/") && !path6.extname(req.path)) {
        const baseUrl = getBaseUrl(req);
        const known = isKnownSpaRoute(req.path);
        const canonical = `${baseUrl}${req.path === "/" ? "/" : req.path}`;
        if (!known) {
          if (wantsMarkdownResponse(req)) {
            res.setHeader("Vary", "Accept");
            return res.status(404).type("text/markdown; charset=utf-8").send("# 404 Not Found\n\nThe requested page does not exist on CreateBio.");
          }
          try {
            const rawHtml = fs6.readFileSync(path6.resolve(process.cwd(), "index.html"), "utf8").replace(/<title>.*?<\/title>/, "<title>Page Not Found (404) \u2014 CreateBio</title>").replace(
              /<meta\s+name="robots"\s+content="[^"]*"\s*\/>/,
              '<meta name="robots" content="noindex, nofollow" />'
            );
            const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
            return res.status(404).type("html").send(transformed);
          } catch {
            return res.status(404).send("Page Not Found");
          }
        }
        emitAgentDiscoveryHeaders(res, baseUrl, canonical);
        if (wantsMarkdownResponse(req)) {
          return res.status(200).type("text/markdown; charset=utf-8").send(buildMarkdownForRoute(req.path, baseUrl));
        }
        const googleCfg = await getGoogleIntegrationsConfig();
        if (googleCfg.gscCode || googleCfg.gaEnabled && googleCfg.gaId) {
          try {
            const rawHtml = await injectGoogleTags(
              fs6.readFileSync(path6.resolve(process.cwd(), "index.html"), "utf8")
            );
            const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
            return res.status(200).type("html").send(transformed);
          } catch {
          }
        }
      }
      return next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path6.resolve(process.cwd(), "dist");
    app.use(express2.static(distPath, { dotfiles: "allow", index: false }));
    app.get("*", async (req, res) => {
      const indexFile = path6.join(distPath, "index.html");
      if (!fs6.existsSync(indexFile)) {
        return res.status(404).send("Build output not found. Run npm run build first.");
      }
      const known = isKnownSpaRoute(req.path);
      const baseUrl = getBaseUrl(req);
      if (!known) {
        if (wantsMarkdownResponse(req)) {
          res.setHeader("Vary", "Accept");
          return res.status(404).type("text/markdown; charset=utf-8").send("# 404 Not Found\n\nThe requested page does not exist on CreateBio.");
        }
        const notFoundHtml = fs6.readFileSync(indexFile, "utf8").replace(/<title>.*?<\/title>/, "<title>Page Not Found (404) \u2014 CreateBio</title>").replace(
          /<meta\s+name="robots"\s+content="[^"]*"\s*\/>/,
          '<meta name="robots" content="noindex, nofollow" />'
        );
        return res.status(404).type("html").send(notFoundHtml);
      }
      const canonical = `${baseUrl}${req.path === "/" ? "/" : req.path}`;
      emitAgentDiscoveryHeaders(res, baseUrl, canonical);
      if (wantsMarkdownResponse(req)) {
        return res.status(200).type("text/markdown; charset=utf-8").send(buildMarkdownForRoute(req.path, baseUrl));
      }
      const meta = routeMeta[req.path];
      let html = fs6.readFileSync(indexFile, "utf8").replace(
        /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/,
        `<link rel="canonical" href="${canonical}" />`
      ).replace(
        /<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/,
        `<meta property="og:url" content="${canonical}" />`
      );
      if (meta) {
        html = html.replace(/<title>.*?<\/title>/, `<title>${meta.title}</title>`).replace(
          /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
          `<meta name="description" content="${meta.description}" />`
        );
      }
      html = await injectGoogleTags(html);
      return res.type("html").send(html);
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`CreateBio server listening on http://0.0.0.0:${PORT}`);
  });
}
startServer();
