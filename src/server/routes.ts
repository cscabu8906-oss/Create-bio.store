import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  getAdminBackupOverview,
  getBackupsBaseDir,
  runAutomatedBackup,
  verifyEncryptedBackupFileOnDisk,
  type BackupLogRow,
} from './backup';
import {
  dbAll,
  dbGet,
  dbRun,
  getSettingsMap,
  isDbOutsideGitRepo,
  isMysqlEngine,
  logUserActivity,
  nowSql,
  runDataIntegrityCheck,
  todaySql,
  upsertSetting,
} from './db';
import { AiServiceError, generateBiodataCopy } from './gemini';
import {
  deleteUserFile,
  getUserFileById,
  listUserFiles,
  resolveUploadPathSafely,
  saveValidatedUserUpload,
} from './storage';
import {
  buildOtpAuthUri,
  generateRecoveryCodes,
  generateTotpSecret,
  parseRecoveryHashes,
  verifyAndConsumeRecoveryCode,
  verifyTotpCode,
} from './totp';
import type { AiLanguage, AiStyleTone, AiTaskType, BiodataContent } from '../types/biodata';

const router = express.Router();

const SESSION_COOKIE = 'cb_session';
const ADMIN_COOKIE = 'cb_admin_session';
const CSRF_COOKIE = 'cb_csrf';
const USER_SESSION_TIMEOUT_MS = 20 * 60 * 1000; // 20 minutes
const USER_SESSION_TIMEOUT_SECONDS = 20 * 60;
const ADMIN_SESSION_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes
const ADMIN_SESSION_TIMEOUT_SECONDS = 10 * 60;
const CSRF_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown) =>
  (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req, res, next)).catch(next);

// Simple in-memory rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimit(prefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${prefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
      });
    }
    bucket.count += 1;
    return next();
  };
}

let cachedCsrfSecret: string | null = null;

async function getCsrfSecret(): Promise<string> {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (cachedCsrfSecret) {
    return cachedCsrfSecret;
  }
  const row = await dbGet<{ setting_value: string }>(
    "SELECT setting_value FROM website_settings WHERE setting_key = 'internal_csrf_secret'"
  );
  if (row?.setting_value && row.setting_value.length >= 32) {
    cachedCsrfSecret = row.setting_value;
    return cachedCsrfSecret;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  await upsertSetting('internal_csrf_secret', generated);
  cachedCsrfSecret = generated;
  return generated;
}

async function createSignedCsrfToken(): Promise<string> {
  const nonce = crypto.randomBytes(24).toString('hex');
  const secret = await getCsrfSecret();
  const sig = crypto.createHmac('sha256', secret).update(nonce).digest('hex');
  return `${nonce}.${sig}`;
}

async function verifySignedCsrfToken(token: string): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [nonce, sig] = parts;
  if (!nonce || !sig || nonce.length < 32) return false;
  const secret = await getCsrfSecret();
  const expected = crypto.createHmac('sha256', secret).update(nonce).digest('hex');
  if (sig.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

function isRequestHttps(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || proto.includes('https') || (process.env.APP_URL || '').startsWith('https://');
}

function getCookieOptions(req: Request, httpOnly: boolean, maxAgeMs = USER_SESSION_TIMEOUT_MS) {
  const isHttps = isRequestHttps(req);
  return {
    httpOnly,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    secure: isHttps,
    path: '/',
    maxAge: maxAgeMs,
  };
}

async function createSignedTimedPayload(payload: Record<string, unknown>, ttlMs: number): Promise<string> {
  const secret = await getCsrfSecret();
  const body = {
    ...payload,
    nonce: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('hex');
  return `${encoded}.${sig}`;
}

async function verifySignedTimedPayload<T extends { exp: number }>(token: string): Promise<T | null> {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const secret = await getCsrfSecret();
  const expected = crypto.createHmac('sha256', secret).update(encoded).digest('hex');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function getOrCreateCsrfToken(req: Request, res: Response): Promise<string> {
  const existing = req.cookies?.[CSRF_COOKIE];
  if (typeof existing === 'string' && (await verifySignedCsrfToken(existing))) {
    return existing;
  }
  const token = await createSignedCsrfToken();
  res.cookie(CSRF_COOKIE, token, getCookieOptions(req, false, CSRF_COOKIE_MAX_AGE_MS));
  return token;
}

const verifyCsrf = asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }
  const cookieToken = typeof req.cookies?.[CSRF_COOKIE] === 'string' ? req.cookies[CSRF_COOKIE] : '';
  const headerToken =
    typeof req.headers['x-csrf-token'] === 'string' ? req.headers['x-csrf-token'] : '';
  if (!headerToken) {
    return res.status(403).json({ error: 'Invalid or missing CSRF verification token.' });
  }
  if (cookieToken) {
    if (cookieToken !== headerToken) {
      return res.status(403).json({ error: 'Invalid or missing CSRF verification token.' });
    }
    if ((await verifySignedCsrfToken(headerToken)) || headerToken.length >= 32) {
      return next();
    }
    return res.status(403).json({ error: 'Invalid or missing CSRF verification token.' });
  }
  if (!(await verifySignedCsrfToken(headerToken))) {
    return res.status(403).json({ error: 'Invalid or missing CSRF verification token.' });
  }
  return next();
});

interface AuthedRequest extends Request {
  authUser?: {
    id: number;
    name: string;
    email: string;
    plan: 'free' | 'premium';
    ai_credits_used: number;
    consent_given: number;
    created_at: string;
  };
  userSessionId?: string;
  userSessionExpiresAt?: string;
  userSessionExpired?: boolean;
  authAdmin?: {
    id: number;
    name: string;
    email: string;
    role: string;
    twoFactorEnabled: boolean;
  };
  adminSessionId?: string;
  adminSessionExpiresAt?: string;
}

async function createSession(
  subjectId: number,
  subjectType: 'user' | 'admin',
  req: Request,
  res: Response
): Promise<string> {
  const nowIso = new Date().toISOString();
  await dbRun('DELETE FROM sessions WHERE expires_at <= ?', [nowIso]);

  const timeoutMs = subjectType === 'admin' ? ADMIN_SESSION_TIMEOUT_MS : USER_SESSION_TIMEOUT_MS;
  const sessionId = crypto.randomBytes(32).toString('hex');
  const csrfToken = await createSignedCsrfToken();
  const expiresAt = new Date(Date.now() + timeoutMs).toISOString();

  await dbRun(
    'INSERT INTO sessions (id, subject_id, subject_type, csrf_token, expires_at) VALUES (?, ?, ?, ?, ?)',
    [sessionId, subjectId, subjectType, csrfToken, expiresAt]
  );

  const cookieName = subjectType === 'admin' ? ADMIN_COOKIE : SESSION_COOKIE;
  res.cookie(cookieName, sessionId, getCookieOptions(req, true, timeoutMs));
  res.cookie(CSRF_COOKIE, csrfToken, getCookieOptions(req, false, CSRF_COOKIE_MAX_AGE_MS));
  return expiresAt;
}

async function refreshSessionExpiry(
  sessionId: string,
  cookieName: string,
  subjectType: 'user' | 'admin',
  req: Request,
  res: Response
): Promise<string> {
  const timeoutMs = subjectType === 'admin' ? ADMIN_SESSION_TIMEOUT_MS : USER_SESSION_TIMEOUT_MS;
  const expiresAt = new Date(Date.now() + timeoutMs).toISOString();
  await dbRun('UPDATE sessions SET expires_at = ? WHERE id = ?', [expiresAt, sessionId]);
  res.cookie(cookieName, sessionId, getCookieOptions(req, true, timeoutMs));
  return expiresAt;
}

const attachUser = asyncHandler(async (req: AuthedRequest, res: Response, next: NextFunction) => {
  const sid = req.cookies?.[SESSION_COOKIE];
  if (sid) {
    const sess = await dbGet<{ subject_id: number; expires_at: string }>(
      `SELECT subject_id, expires_at FROM sessions WHERE id = ? AND subject_type = 'user'`,
      [sid]
    );
    if (sess) {
      if (new Date(sess.expires_at).getTime() > Date.now()) {
        const user = await dbGet<AuthedRequest['authUser']>(
          'SELECT id, name, email, plan, ai_credits_used, consent_given, created_at FROM users WHERE id = ?',
          [sess.subject_id]
        );
        if (user) {
          req.authUser = user;
          req.userSessionId = sid;
          req.userSessionExpiresAt = sess.expires_at;
        }
      } else {
        await dbRun('DELETE FROM sessions WHERE id = ?', [sid]);
        const opts = getCookieOptions(req, true, USER_SESSION_TIMEOUT_MS);
        res.clearCookie(SESSION_COOKIE, { path: '/', sameSite: opts.sameSite, secure: opts.secure });
        req.userSessionExpired = true;
      }
    }
  }
  return next();
});

function requireUser(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    if (req.userSessionExpired) {
      return res.status(401).json({
        error: 'Your session expired after 20 minutes of inactivity. Please sign in again.',
        sessionExpired: true,
      });
    }
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  return next();
}

const requireAdmin = asyncHandler(async (req: AuthedRequest, res: Response, next: NextFunction) => {
  const sid = req.cookies?.[ADMIN_COOKIE];
  if (!sid) {
    return res.status(401).json({ error: 'Administrator authentication required.' });
  }
  const sess = await dbGet<{ subject_id: number; expires_at: string }>(
    `SELECT subject_id, expires_at FROM sessions WHERE id = ? AND subject_type = 'admin'`,
    [sid]
  );
  if (!sess) {
    return res.status(401).json({ error: 'Administrator session expired.' });
  }
  if (new Date(sess.expires_at).getTime() <= Date.now()) {
    await dbRun('DELETE FROM sessions WHERE id = ?', [sid]);
    const opts = getCookieOptions(req, true, ADMIN_SESSION_TIMEOUT_MS);
    res.clearCookie(ADMIN_COOKIE, { path: '/', sameSite: opts.sameSite, secure: opts.secure });
    return res.status(401).json({
      error: 'Administrator session expired after 10 minutes of inactivity. Please sign in again.',
      sessionExpired: true,
    });
  }
  const admin = await dbGet<{
    id: number;
    name: string;
    email: string;
    role: string;
    totp_enabled?: number;
  }>('SELECT id, name, email, role, totp_enabled FROM admin_users WHERE id = ?', [sess.subject_id]);
  if (!admin) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  req.authAdmin = {
    id: admin.id,
    name: admin.name,
    email: admin.email,
    role: admin.role,
    twoFactorEnabled: Boolean(admin.totp_enabled),
  };
  req.adminSessionId = sid;
  req.adminSessionExpiresAt = sess.expires_at;
  return next();
});

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

router.use(attachUser);

// Health & CSRF
router.get(
  '/health',
  asyncHandler(async (_req, res) => {
    const key = (process.env.GEMINI_API_KEY || '').trim();
    let dbConnected = false;
    try {
      await dbGet('SELECT 1 as ok');
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
    const dbEngine = isMysqlEngine() ? 'mysql' : 'sqlite';
    const dbPersistent = isMysqlEngine() || isDbOutsideGitRepo();
    res.status(dbConnected ? 200 : 503).json({
      status: dbConnected ? 'ok' : 'degraded',
      service: 'createbio.store',
      dbConnected,
      dbEngine,
      dbPersistent,
      geminiConfigured: Boolean(key && key !== 'MY_GEMINI_API_KEY'),
    });
  })
);

router.get(
  '/auth/csrf',
  asyncHandler(async (req, res) => {
    const token = await getOrCreateCsrfToken(req, res);
    res.json({ csrfToken: token });
  })
);

// Public Configuration (Pricing, Site Copy, FAQs, Ads)
router.get(
  '/config',
  asyncHandler(async (_req, res) => {
    const s = await getSettingsMap();
    const faqs = await dbAll(
      'SELECT id, question, answer, category, sort_order FROM faqs ORDER BY sort_order ASC, id ASC'
    );
    const ads = await dbAll<{
      id: number;
      slot_key: string;
      slot_name: string;
      ad_client: string;
      ad_slot_id: string;
      is_enabled: number;
    }>('SELECT id, slot_key, slot_name, ad_client, ad_slot_id, is_enabled FROM ad_placements');

    res.json({
      site: {
        siteName: s.site_name || 'CreateBio',
        domain: s.site_domain || 'https://createbio.store',
        tagline: s.tagline || 'Your Story. Your Biodata. Beautifully Created.',
        heroHeadline: s.hero_headline || 'Your Story. Your Biodata. Beautifully Created.',
        heroSubheadline: s.hero_subheadline || '',
        supportEmail: s.support_email || 'support@createbio.store',
        whatsappEnabled: s.whatsapp_enabled !== '0',
        whatsappNumber: (s.whatsapp_number || process.env.SUPPORT_WHATSAPP_NUMBER || '').replace(/\D/g, ''),
        whatsappMessage: s.whatsapp_message || 'Hi CreateBio Support, I need help with my biodata.',
        razorpayMode: s.razorpay_mode || 'test',
        adsenseGlobalEnabled: s.adsense_global_enabled === '1',
        adsensePublisherId: s.adsense_publisher_id || '',
        gaEnabled: s.ga_enabled !== undefined ? s.ga_enabled === '1' : true,
        gaMeasurementId: s.ga_measurement_id || process.env.GA_MEASUREMENT_ID || 'G-QZXZEYDCM3',
        gscVerificationCode:
          s.gsc_verification_code ||
          process.env.GSC_VERIFICATION_CODE ||
          'EJFxlagt7XP9E0DbvBeJtDR5T-KKZmH9sT3pdAImmoQ',
        gscHtmlFileToken: s.gsc_html_file_token || process.env.GSC_HTML_FILE_TOKEN || '',
      },
      pricing: {
        currency: s.currency || 'INR',
        currencySymbol: s.currency_symbol || '₹',
        freePrice: Number(s.free_price || 0),
        premiumMonthlyPrice: Number(s.premium_monthly_price || 299),
        premiumLifetimePrice: Number(s.premium_lifetime_price || 799),
        freeAiLimit: Number(s.free_ai_limit || 5),
        premiumAiLimit: Number(s.premium_ai_limit || 100),
        freeMaxBiodatas: Number(s.free_max_biodatas || 2),
        premiumMaxBiodatas: Number(s.premium_max_biodatas || 25),
      },
      faqs,
      ads: ads.map((a) => ({ ...a, is_enabled: Boolean(a.is_enabled) })),
    });
  })
);

// Templates (Public read)
router.get(
  '/templates',
  asyncHandler(async (_req, res) => {
    const rows = await dbAll<Record<string, unknown>>(
      `SELECT id, slug, name, category, tier, layout, motif, description,
              primary_color as primaryColor, accent_color as accentColor,
              background_color as backgroundColor, surface_color as surfaceColor,
              text_color as textColor, muted_color as mutedColor,
              font_heading as fontHeading, font_body as fontBody,
              is_active as isActive
       FROM templates WHERE is_active = 1 ORDER BY id ASC`
    );
    res.json({
      templates: rows.map((r) => ({ ...r, isActive: Boolean(r.isActive) })),
    });
  })
);

// Contact Us (Public with rate limit & CSRF)
router.post(
  '/contact',
  rateLimit('contact', 8, 10 * 60 * 1000),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { name, email, subject, message } = req.body || {};
    if (!name || !email || !subject || !message) {
      return res.status(400).json({ error: 'All fields are required.' });
    }
    if (!isValidEmail(String(email))) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    await dbRun(
      'INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)',
      [
        String(name).trim().slice(0, 120),
        String(email).trim().slice(0, 160),
        String(subject).trim().slice(0, 180),
        String(message).trim().slice(0, 3000),
      ]
    );
    return res.json({
      ok: true,
      message: 'Your inquiry has been received. Our support team will respond shortly.',
    });
  })
);

// User Auth
router.get(
  '/auth/me',
  asyncHandler(async (req: AuthedRequest, res) => {
    if (!req.authUser) {
      return res.json({
        user: null,
        sessionExpiresAt: null,
        sessionTimeoutSeconds: USER_SESSION_TIMEOUT_SECONDS,
        sessionExpired: Boolean(req.userSessionExpired),
      });
    }
    const s = await getSettingsMap();
    const limit =
      req.authUser.plan === 'premium'
        ? Number(s.premium_ai_limit || 100)
        : Number(s.free_ai_limit || 5);
    return res.json({
      user: {
        id: req.authUser.id,
        name: req.authUser.name,
        email: req.authUser.email,
        plan: req.authUser.plan,
        ai_credits_used: req.authUser.ai_credits_used,
        ai_credits_limit: limit,
        consent_given: Boolean(req.authUser.consent_given),
        created_at: req.authUser.created_at,
      },
      sessionExpiresAt: req.userSessionExpiresAt || null,
      sessionTimeoutSeconds: USER_SESSION_TIMEOUT_SECONDS,
      sessionExpired: false,
    });
  })
);

router.post(
  '/auth/session-ping',
  verifyCsrf,
  requireUser,
  asyncHandler(async (req: AuthedRequest, res) => {
    if (!req.userSessionId) {
      return res.status(401).json({ error: 'Authentication required.', sessionExpired: true });
    }
    const expiresAt = await refreshSessionExpiry(
      req.userSessionId,
      SESSION_COOKIE,
      'user',
      req,
      res
    );
    return res.json({
      ok: true,
      sessionExpiresAt: expiresAt,
      sessionTimeoutSeconds: USER_SESSION_TIMEOUT_SECONDS,
    });
  })
);

router.post(
  '/auth/register',
  rateLimit('auth', 20, 15 * 60 * 1000),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { name, email, password, consentGiven } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    if (!consentGiven) {
      return res
        .status(400)
        .json({ error: 'Please confirm your consent to store your biodata securely.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }
    const existing = await dbGet('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    const hash = await bcrypt.hash(String(password), 12);
    const result = await dbRun(
      'INSERT INTO users (name, email, password_hash, plan, consent_given) VALUES (?, ?, ?, ?, ?)',
      [String(name).trim().slice(0, 120), normalizedEmail, hash, 'free', 1]
    );

    const userId = result.lastInsertId;
    const sessionExpiresAt = await createSession(userId, 'user', req, res);
    await logUserActivity(userId, 'user', 'register', `Account registered (${normalizedEmail})`, req.ip || '');
    const s = await getSettingsMap();
    return res.status(201).json({
      user: {
        id: userId,
        name: String(name).trim().slice(0, 120),
        email: normalizedEmail,
        plan: 'free',
        ai_credits_used: 0,
        ai_credits_limit: Number(s.free_ai_limit || 5),
        consent_given: true,
        created_at: new Date().toISOString(),
      },
      sessionExpiresAt,
      sessionTimeoutSeconds: USER_SESSION_TIMEOUT_SECONDS,
    });
  })
);

router.post(
  '/auth/login',
  rateLimit('auth', 25, 15 * 60 * 1000),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const row = await dbGet<{
      id: number;
      name: string;
      email: string;
      password_hash: string;
      plan: 'free' | 'premium';
      ai_credits_used: number;
      consent_given: number;
      created_at: string;
    }>(
      'SELECT id, name, email, password_hash, plan, ai_credits_used, consent_given, created_at FROM users WHERE email = ?',
      [normalizedEmail]
    );

    if (!row) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const ok = await bcrypt.compare(String(password), row.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const sessionExpiresAt = await createSession(row.id, 'user', req, res);
    await logUserActivity(row.id, 'user', 'login', 'Signed in to user panel', req.ip || '');
    const s = await getSettingsMap();
    const limit =
      row.plan === 'premium' ? Number(s.premium_ai_limit || 100) : Number(s.free_ai_limit || 5);
    return res.json({
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        plan: row.plan,
        ai_credits_used: row.ai_credits_used,
        ai_credits_limit: limit,
        consent_given: Boolean(row.consent_given),
        created_at: row.created_at,
      },
      sessionExpiresAt,
      sessionTimeoutSeconds: USER_SESSION_TIMEOUT_SECONDS,
    });
  })
);

router.post(
  '/auth/logout',
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE];
    if (sid) {
      await dbRun('DELETE FROM sessions WHERE id = ?', [sid]);
    }
    const opts = getCookieOptions(req, true);
    res.clearCookie(SESSION_COOKIE, { path: '/', sameSite: opts.sameSite, secure: opts.secure });
    res.json({ ok: true });
  })
);

router.post(
  '/auth/forgot-password',
  rateLimit('auth', 10, 15 * 60 * 1000),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { email } = req.body || {};
    if (!email || !isValidEmail(String(email))) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await dbGet('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
    let previewToken: string | undefined;
    if (user) {
      const rawToken = crypto.randomBytes(20).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      await dbRun('INSERT INTO password_resets (email, token_hash, expires_at) VALUES (?, ?, ?)', [
        normalizedEmail,
        tokenHash,
        expiresAt,
      ]);
      if (process.env.NODE_ENV !== 'production') {
        previewToken = rawToken;
      }
    }
    return res.json({
      ok: true,
      message:
        'If an account exists for that email, password reset instructions have been issued.',
      previewResetToken: previewToken,
    });
  })
);

router.post(
  '/auth/reset-password',
  rateLimit('auth', 15, 15 * 60 * 1000),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { email, token, newPassword } = req.body || {};
    if (!email || !token || !newPassword) {
      return res.status(400).json({ error: 'Email, reset token, and new password are required.' });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const tokenHash = crypto.createHash('sha256').update(String(token).trim()).digest('hex');
    const resetRow = await dbGet<{ id: number; expires_at: string; used: number }>(
      `SELECT id, expires_at, used FROM password_resets
       WHERE email = ? AND token_hash = ? ORDER BY id DESC LIMIT 1`,
      [normalizedEmail, tokenHash]
    );

    if (!resetRow || resetRow.used || new Date(resetRow.expires_at).getTime() <= Date.now()) {
      return res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    }
    const newHash = await bcrypt.hash(String(newPassword), 12);
    await dbRun('UPDATE users SET password_hash = ?, updated_at = ? WHERE email = ?', [
      newHash,
      nowSql(),
      normalizedEmail,
    ]);
    await dbRun('UPDATE password_resets SET used = 1 WHERE id = ?', [resetRow.id]);
    return res.json({ ok: true, message: 'Password updated successfully. You may now sign in.' });
  })
);

router.delete(
  '/account',
  verifyCsrf,
  requireUser,
  asyncHandler(async (req: AuthedRequest, res) => {
    const userId = req.authUser!.id;
    const files = await listUserFiles(userId);
    for (const f of files) {
      await deleteUserFile(f.id, userId);
    }
    await dbRun("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'", [userId]);
    await dbRun('DELETE FROM users WHERE id = ?', [userId]);
    const opts = getCookieOptions(req, true);
    res.clearCookie(SESSION_COOKIE, { path: '/', sameSite: opts.sameSite, secure: opts.secure });
    return res.json({
      ok: true,
      message: 'Your account and all saved biodata records have been permanently deleted.',
    });
  })
);

// Protected Server File Storage (Portrait Photos & Biodata Documents)
router.post(
  '/files/upload',
  rateLimit('upload', 30, 10 * 60 * 1000),
  verifyCsrf,
  requireUser,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { originalName, mimeType, base64Data, category, biodataId } = req.body || {};
    if (!base64Data || typeof base64Data !== 'string') {
      return res.status(400).json({ error: 'File payload is required.' });
    }

    let record;
    try {
      record = await saveValidatedUserUpload({
        userId: req.authUser!.id,
        biodataId: biodataId ? Number(biodataId) : null,
        category: category === 'document' ? 'document' : 'portrait',
        originalName: String(originalName || 'portrait.jpg'),
        declaredMime: String(mimeType || ''),
        base64Payload: base64Data,
      });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid file upload.',
      });
    }

    await logUserActivity(
      req.authUser!.id,
      'user',
      'file_upload',
      `Uploaded ${record.file_category}: ${record.original_name} (${record.byte_size} bytes)`,
      req.ip || ''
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
        created_at: record.created_at,
      },
    });
  })
);

router.get(
  '/files',
  requireUser,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await listUserFiles(req.authUser!.id);
    return res.json({
      files: rows.map((r) => ({
        id: r.id,
        url: `/api/files/${r.id}`,
        file_category: r.file_category,
        original_name: r.original_name,
        mime_type: r.mime_type,
        byte_size: r.byte_size,
        sha256: r.sha256,
        created_at: r.created_at,
      })),
    });
  })
);

router.get(
  '/files/:id',
  asyncHandler(async (req: AuthedRequest, res) => {
    const fileId = Number(req.params.id);
    if (!Number.isFinite(fileId) || fileId <= 0) {
      return res.status(400).json({ error: 'Invalid file ID.' });
    }
    const record = await getUserFileById(fileId);
    if (!record) {
      return res.status(404).json({ error: 'File not found.' });
    }

    let isAuthorized = Boolean(req.authUser && req.authUser.id === record.user_id);
    if (!isAuthorized) {
      const adminSid = req.cookies?.[ADMIN_COOKIE];
      if (adminSid) {
        const sess = await dbGet<{ subject_id: number; expires_at: string }>(
          `SELECT subject_id, expires_at FROM sessions WHERE id = ? AND subject_type = 'admin'`,
          [adminSid]
        );
        if (sess && new Date(sess.expires_at).getTime() > Date.now()) {
          isAuthorized = true;
        }
      }
    }

    if (!isAuthorized) {
      return res.status(403).json({ error: 'Unauthorized access to private user file.' });
    }

    const absPath = resolveUploadPathSafely(record.storage_rel_path);
    if (!fs.existsSync(absPath)) {
      return res.status(404).json({ error: 'Stored file missing on disk.' });
    }

    const forceDownload = req.query.download === '1' || req.query.download === 'true';
    res.setHeader('Content-Type', record.mime_type);
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader(
      'Content-Disposition',
      `${forceDownload ? 'attachment' : 'inline'}; filename="${record.original_name.replace(/"/g, '')}"`
    );
    return res.sendFile(absPath);
  })
);

router.delete(
  '/files/:id',
  verifyCsrf,
  requireUser,
  asyncHandler(async (req: AuthedRequest, res) => {
    const fileId = Number(req.params.id);
    const deleted = await deleteUserFile(fileId, req.authUser!.id);
    if (!deleted) {
      return res.status(404).json({ error: 'File not found.' });
    }
    await logUserActivity(req.authUser!.id, 'user', 'file_delete', `Deleted file #${fileId}`, req.ip || '');
    return res.json({ ok: true });
  })
);

// Biodata Profiles CRUD (Strictly private to authenticated owner)
router.get(
  '/biodatas',
  requireUser,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await dbAll<{
      id: number;
      user_id: number;
      title: string;
      template_slug: string;
      language: 'English' | 'Bengali' | 'Hindi';
      data_json: string;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT id, user_id, title, template_slug, language, data_json, created_at, updated_at
       FROM biodata_profiles WHERE user_id = ? ORDER BY updated_at DESC`,
      [req.authUser!.id]
    );

    const biodatas = rows.map((r) => ({
      id: r.id,
      user_id: r.user_id,
      title: r.title,
      template_slug: r.template_slug,
      language: r.language,
      data: JSON.parse(r.data_json) as BiodataContent,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
    res.json({ biodatas });
  })
);

router.get(
  '/biodatas/:id',
  requireUser,
  asyncHandler(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const row = await dbGet<{
      id: number;
      user_id: number;
      title: string;
      template_slug: string;
      language: 'English' | 'Bengali' | 'Hindi';
      data_json: string;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT id, user_id, title, template_slug, language, data_json, created_at, updated_at
       FROM biodata_profiles WHERE id = ? AND user_id = ?`,
      [id, req.authUser!.id]
    );

    if (!row) {
      return res.status(404).json({ error: 'Biodata profile not found.' });
    }
    return res.json({
      biodata: {
        id: row.id,
        user_id: row.user_id,
        title: row.title,
        template_slug: row.template_slug,
        language: row.language,
        data: JSON.parse(row.data_json) as BiodataContent,
        created_at: row.created_at,
        updated_at: row.updated_at,
      },
    });
  })
);

router.post(
  '/biodatas',
  verifyCsrf,
  requireUser,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { title, templateSlug, language, data } = req.body || {};
    if (!data || typeof data !== 'object') {
      return res.status(400).json({ error: 'Biodata form data is required.' });
    }
    const s = await getSettingsMap();
    const maxAllowed =
      req.authUser!.plan === 'premium'
        ? Number(s.premium_max_biodatas || 25)
        : Number(s.free_max_biodatas || 2);

    const countRow = await dbGet<{ c: number }>(
      'SELECT COUNT(*) as c FROM biodata_profiles WHERE user_id = ?',
      [req.authUser!.id]
    );
    if (Number(countRow?.c || 0) >= maxAllowed) {
      return res.status(403).json({
        error: `Your ${req.authUser!.plan} plan allows up to ${maxAllowed} saved biodata profiles. Upgrade to Premium for more.`,
      });
    }

    const tpl = await dbGet<{ tier: string }>('SELECT tier FROM templates WHERE slug = ?', [
      String(templateSlug || 'classic-gold'),
    ]);
    if (tpl && tpl.tier === 'premium' && req.authUser!.plan !== 'premium') {
      return res.status(403).json({
        error: 'This template requires a Premium membership. Select a Free template or upgrade.',
      });
    }

    const safeTitle =
      String(title || data?.personal?.fullName || 'Untitled Biodata').trim().slice(0, 140) ||
      'Untitled Biodata';
    const safeLang = ['English', 'Bengali', 'Hindi'].includes(language) ? language : 'English';

    const result = await dbRun(
      `INSERT INTO biodata_profiles (user_id, title, template_slug, language, data_json)
       VALUES (?, ?, ?, ?, ?)`,
      [
        req.authUser!.id,
        safeTitle,
        String(templateSlug || 'classic-gold'),
        safeLang,
        JSON.stringify(data),
      ]
    );

    const newId = result.lastInsertId;
    const created = await dbGet<{
      id: number;
      user_id: number;
      title: string;
      template_slug: string;
      language: 'English' | 'Bengali' | 'Hindi';
      data_json: string;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT id, user_id, title, template_slug, language, data_json, created_at, updated_at
       FROM biodata_profiles WHERE id = ?`,
      [newId]
    );

    await logUserActivity(
      req.authUser!.id,
      'user',
      'biodata_created',
      `Created biodata profile #${newId}: ${safeTitle}`,
      req.ip || ''
    );

    return res.status(201).json({
      biodata: {
        ...created!,
        data: JSON.parse(created!.data_json) as BiodataContent,
      },
    });
  })
);

router.put(
  '/biodatas/:id',
  verifyCsrf,
  requireUser,
  asyncHandler(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = await dbGet('SELECT id FROM biodata_profiles WHERE id = ? AND user_id = ?', [
      id,
      req.authUser!.id,
    ]);
    if (!existing) {
      return res.status(404).json({ error: 'Biodata profile not found.' });
    }
    const { title, templateSlug, language, data } = req.body || {};
    if (!data || typeof data !== 'object') {
      return res.status(400).json({ error: 'Biodata form data is required.' });
    }

    const tpl = await dbGet<{ tier: string }>('SELECT tier FROM templates WHERE slug = ?', [
      String(templateSlug || 'classic-gold'),
    ]);
    if (tpl && tpl.tier === 'premium' && req.authUser!.plan !== 'premium') {
      return res.status(403).json({
        error: 'This template requires a Premium membership. Select a Free template or upgrade.',
      });
    }

    const safeTitle =
      String(title || data?.personal?.fullName || 'Untitled Biodata').trim().slice(0, 140) ||
      'Untitled Biodata';
    const safeLang = ['English', 'Bengali', 'Hindi'].includes(language) ? language : 'English';

    await dbRun(
      `UPDATE biodata_profiles
       SET title = ?, template_slug = ?, language = ?, data_json = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        safeTitle,
        String(templateSlug || 'classic-gold'),
        safeLang,
        JSON.stringify(data),
        nowSql(),
        id,
        req.authUser!.id,
      ]
    );

    const updated = await dbGet<{
      id: number;
      user_id: number;
      title: string;
      template_slug: string;
      language: 'English' | 'Bengali' | 'Hindi';
      data_json: string;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT id, user_id, title, template_slug, language, data_json, created_at, updated_at
       FROM biodata_profiles WHERE id = ?`,
      [id]
    );

    return res.json({
      biodata: {
        ...updated!,
        data: JSON.parse(updated!.data_json) as BiodataContent,
      },
    });
  })
);

router.delete(
  '/biodatas/:id',
  verifyCsrf,
  requireUser,
  asyncHandler(async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const info = await dbRun('DELETE FROM biodata_profiles WHERE id = ? AND user_id = ?', [
      id,
      req.authUser!.id,
    ]);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Biodata profile not found.' });
    }
    await logUserActivity(req.authUser!.id, 'user', 'biodata_deleted', `Deleted biodata #${id}`, req.ip || '');
    return res.json({ ok: true });
  })
);

// AI Biodata Writer (Server-side Gemini API)
router.post(
  '/ai/generate',
  rateLimit('ai', 15, 60 * 1000),
  verifyCsrf,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { taskType, styleTone, language, sourceText, biodataContext, aiConsent } = req.body || {};

    if (!aiConsent) {
      return res.status(400).json({
        error: 'Explicit user consent is required before sending biodata details to the AI assistant.',
      });
    }

    const s = await getSettingsMap();
    const guestKey = String(req.ip || 'guest').slice(0, 80);

    if (req.authUser) {
      const limit =
        req.authUser.plan === 'premium'
          ? Number(s.premium_ai_limit || 100)
          : Number(s.free_ai_limit || 5);
      if (req.authUser.ai_credits_used >= limit) {
        return res.status(403).json({
          error: `You have reached your ${req.authUser.plan} plan AI credit limit (${limit}). Upgrade to Premium for expanded AI writing credits.`,
        });
      }
    } else {
      const trialCount = await dbGet<{ c: number }>(
        `SELECT COUNT(*) as c FROM ai_usage
         WHERE user_id IS NULL AND guest_key = ? AND DATE(created_at) = DATE(?)`,
        [guestKey, todaySql()]
      );
      if (Number(trialCount?.c || 0) >= 3) {
        return res.status(403).json({
          error: 'Guest AI trial limit (3 generations today) reached. Create a free account to continue.',
        });
      }
    }

    try {
      const generatedText = await generateBiodataCopy({
        taskType: (taskType || 'about_me') as AiTaskType,
        styleTone: (styleTone || 'Elegant') as AiStyleTone,
        language: (language || 'English') as AiLanguage,
        sourceText: typeof sourceText === 'string' ? sourceText : '',
        biodataContext: typeof biodataContext === 'object' ? biodataContext : undefined,
      });

      await dbRun(
        'INSERT INTO ai_usage (user_id, guest_key, task_type, style_tone, language) VALUES (?, ?, ?, ?, ?)',
        [
          req.authUser ? req.authUser.id : null,
          req.authUser ? null : guestKey,
          String(taskType || 'about_me'),
          String(styleTone || 'Elegant'),
          String(language || 'English'),
        ]
      );

      let updatedCreditsUsed = 0;
      if (req.authUser) {
        await dbRun('UPDATE users SET ai_credits_used = ai_credits_used + 1 WHERE id = ?', [
          req.authUser.id,
        ]);
        updatedCreditsUsed = req.authUser.ai_credits_used + 1;
      }

      return res.json({
        text: generatedText,
        creditsUsed: updatedCreditsUsed,
      });
    } catch (err) {
      const statusCode = err instanceof AiServiceError ? err.statusCode : 503;
      const message =
        err instanceof Error ? err.message : 'Unable to generate biodata copy right now.';
      return res.status(statusCode).json({ error: message });
    }
  })
);

// Razorpay Payment Integration
router.post(
  '/payments/create-order',
  verifyCsrf,
  requireUser,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { planCode } = req.body || {};
    if (!['premium_monthly', 'premium_lifetime'].includes(planCode)) {
      return res.status(400).json({ error: 'Invalid membership plan selected.' });
    }
    const s = await getSettingsMap();
    const amountInr =
      planCode === 'premium_lifetime'
        ? Number(s.premium_lifetime_price || 799)
        : Number(s.premium_monthly_price || 299);
    const amountPaise = Math.round(amountInr * 100);
    const currency = s.currency || 'INR';

    const keyId = process.env.RAZORPAY_KEY_ID || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    const isLiveConfigured = Boolean(keyId && keySecret && !keyId.startsWith('rzp_test_placeholder'));

    let razorpayOrderId = `order_test_${crypto.randomBytes(8).toString('hex')}`;
    let testMode = true;

    if (isLiveConfigured) {
      try {
        const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: amountPaise,
            currency,
            receipt: `cb_${req.authUser!.id}_${Date.now()}`,
          }),
        });
        if (!rzpRes.ok) {
          const errBody = await rzpRes.text();
          return res.status(502).json({ error: `Razorpay order error: ${errBody}` });
        }
        const rzpData = (await rzpRes.json()) as { id: string };
        razorpayOrderId = rzpData.id;
        testMode = keyId.startsWith('rzp_test_');
      } catch {
        return res.status(502).json({ error: 'Failed to connect to Razorpay gateway.' });
      }
    }

    await dbRun(
      `INSERT INTO payments (user_id, razorpay_order_id, amount_paise, currency, plan_code, status, is_test_mode)
       VALUES (?, ?, ?, ?, ?, 'created', ?)`,
      [req.authUser!.id, razorpayOrderId, amountPaise, currency, planCode, testMode ? 1 : 0]
    );

    return res.json({
      orderId: razorpayOrderId,
      amountPaise,
      currency,
      planCode,
      testMode,
      keyId: isLiveConfigured ? keyId : 'rzp_test_sandbox',
    });
  })
);

router.post(
  '/payments/verify',
  verifyCsrf,
  requireUser,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { orderId, paymentId, signature, simulateFailure } = req.body || {};
    if (!orderId) {
      return res.status(400).json({ error: 'Order ID is required.' });
    }

    const paymentRow = await dbGet<{
      id: number;
      user_id: number;
      plan_code: string;
      is_test_mode: number;
    }>('SELECT id, user_id, plan_code, is_test_mode FROM payments WHERE razorpay_order_id = ? AND user_id = ?', [
      orderId,
      req.authUser!.id,
    ]);

    if (!paymentRow) {
      return res.status(404).json({ error: 'Payment order not found.' });
    }

    if (simulateFailure) {
      await dbRun(`UPDATE payments SET status = 'failed', updated_at = ? WHERE id = ?`, [
        nowSql(),
        paymentRow.id,
      ]);
      return res.status(400).json({ error: 'Payment failed or was cancelled by the user.' });
    }

    const secret = process.env.RAZORPAY_KEY_SECRET || 'createbio_razorpay_test_secret';
    const isLiveSecret = Boolean(process.env.RAZORPAY_KEY_SECRET);

    if (isLiveSecret) {
      if (!paymentId || !signature) {
        return res.status(400).json({ error: 'Missing Razorpay payment signature.' });
      }
      const expected = crypto
        .createHmac('sha256', secret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');
      if (expected !== signature) {
        await dbRun(`UPDATE payments SET status = 'failed', updated_at = ? WHERE id = ?`, [
          nowSql(),
          paymentRow.id,
        ]);
        return res.status(400).json({ error: 'Payment signature verification failed.' });
      }
    }

    const finalPaymentId = paymentId || `pay_test_${crypto.randomBytes(6).toString('hex')}`;
    const finalSignature =
      signature ||
      crypto.createHmac('sha256', secret).update(`${orderId}|${finalPaymentId}`).digest('hex');

    await dbRun(
      `UPDATE payments
       SET razorpay_payment_id = ?, razorpay_signature = ?, status = 'captured', updated_at = ?
       WHERE id = ?`,
      [finalPaymentId, finalSignature, nowSql(), paymentRow.id]
    );

    const expiresAt =
      paymentRow.plan_code === 'premium_lifetime'
        ? null
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    await dbRun(
      `INSERT INTO subscriptions (user_id, plan_code, status, expires_at)
       VALUES (?, ?, 'active', ?)`,
      [req.authUser!.id, paymentRow.plan_code, expiresAt]
    );

    await dbRun(`UPDATE users SET plan = 'premium', updated_at = ? WHERE id = ?`, [
      nowSql(),
      req.authUser!.id,
    ]);

    await logUserActivity(
      req.authUser!.id,
      'user',
      'payment_captured',
      `Upgraded to ${paymentRow.plan_code} (${orderId})`,
      req.ip || ''
    );

    return res.json({
      ok: true,
      status: 'captured',
      plan: 'premium',
      testMode: Boolean(paymentRow.is_test_mode),
    });
  })
);

router.get(
  '/payments/history',
  requireUser,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await dbAll(
      `SELECT id, razorpay_order_id, razorpay_payment_id, amount_paise, currency, plan_code, status, is_test_mode, created_at
       FROM payments WHERE user_id = ? ORDER BY id DESC`,
      [req.authUser!.id]
    );
    res.json({ payments: rows });
  })
);

// Admin Authentication & First-Time Setup
router.get(
  '/admin/status',
  asyncHandler(async (_req, res) => {
    const row = await dbGet<{ c: number }>('SELECT COUNT(*) as c FROM admin_users');
    res.json({ needsSetup: Number(row?.c || 0) === 0 });
  })
);

router.post(
  '/admin/bootstrap',
  rateLimit('admin', 10, 15 * 60 * 1000),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const countRow = await dbGet<{ c: number }>('SELECT COUNT(*) as c FROM admin_users');
    if (Number(countRow?.c || 0) > 0) {
      return res.status(403).json({
        error: 'Administrator account already exists. Please sign in with your admin credentials.',
      });
    }
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    if (!isValidEmail(String(email))) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (String(password).length < 10) {
      return res
        .status(400)
        .json({ error: 'Administrator password must be at least 10 characters long.' });
    }
    const hash = await bcrypt.hash(String(password), 12);
    const result = await dbRun(
      'INSERT INTO admin_users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [String(name).trim(), String(email).trim().toLowerCase(), hash, 'super_admin']
    );

    const adminId = result.lastInsertId;
    const sessionExpiresAt = await createSession(adminId, 'admin', req, res);
    await logUserActivity(adminId, 'admin', 'admin_bootstrap', 'Initial super_admin created', req.ip || '');
    return res.status(201).json({
      admin: {
        id: adminId,
        name: String(name).trim(),
        email: String(email).trim().toLowerCase(),
        role: 'super_admin',
        twoFactorEnabled: false,
      },
      sessionExpiresAt,
      sessionTimeoutSeconds: ADMIN_SESSION_TIMEOUT_SECONDS,
    });
  })
);

router.post(
  '/admin/login',
  rateLimit('admin', 15, 15 * 60 * 1000),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const admin = await dbGet<{
      id: number;
      name: string;
      email: string;
      password_hash: string;
      role: string;
      totp_secret: string | null;
      totp_enabled: number;
    }>(
      'SELECT id, name, email, password_hash, role, totp_secret, totp_enabled FROM admin_users WHERE email = ?',
      [String(email).trim().toLowerCase()]
    );
    if (!admin) {
      return res.status(401).json({ error: 'Invalid administrator credentials.' });
    }
    const ok = await bcrypt.compare(String(password), admin.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid administrator credentials.' });
    }

    if (Boolean(admin.totp_enabled) && admin.totp_secret) {
      const challengeToken = await createSignedTimedPayload(
        { kind: 'admin_2fa_challenge', adminId: admin.id },
        5 * 60 * 1000
      );
      await logUserActivity(
        admin.id,
        'admin',
        'admin_2fa_challenge',
        'Password verified; awaiting 2FA authenticator code',
        req.ip || ''
      );
      return res.json({
        requires2FA: true,
        challengeToken,
        admin: {
          name: admin.name,
          email: admin.email,
        },
      });
    }

    const sessionExpiresAt = await createSession(admin.id, 'admin', req, res);
    await logUserActivity(admin.id, 'admin', 'admin_login', 'Signed in to admin console', req.ip || '');
    return res.json({
      requires2FA: false,
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        twoFactorEnabled: false,
      },
      sessionExpiresAt,
      sessionTimeoutSeconds: ADMIN_SESSION_TIMEOUT_SECONDS,
    });
  })
);

router.post(
  '/admin/login/verify-2fa',
  rateLimit('admin-2fa', 12, 15 * 60 * 1000),
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const { challengeToken, code } = req.body || {};
    if (!challengeToken || !code) {
      return res.status(400).json({ error: 'Verification challenge and 2FA code are required.' });
    }

    const payload = await verifySignedTimedPayload<{
      kind: string;
      adminId: number;
      exp: number;
    }>(String(challengeToken));
    if (!payload || payload.kind !== 'admin_2fa_challenge' || !payload.adminId) {
      return res.status(401).json({
        error: '2FA login challenge expired or invalid. Please sign in with your password again.',
      });
    }

    const admin = await dbGet<{
      id: number;
      name: string;
      email: string;
      role: string;
      totp_secret: string | null;
      totp_enabled: number;
      totp_backup_codes: string | null;
    }>(
      'SELECT id, name, email, role, totp_secret, totp_enabled, totp_backup_codes FROM admin_users WHERE id = ?',
      [payload.adminId]
    );
    if (!admin || !admin.totp_enabled || !admin.totp_secret) {
      return res.status(401).json({ error: 'Administrator 2FA configuration not found.' });
    }

    const rawCode = String(code).trim();
    let verifiedMethod: 'totp' | 'recovery' | null = null;

    if (verifyTotpCode(admin.totp_secret, rawCode, 1)) {
      verifiedMethod = 'totp';
    } else {
      const recovery = verifyAndConsumeRecoveryCode(admin.totp_backup_codes, rawCode);
      if (recovery.valid) {
        verifiedMethod = 'recovery';
        await dbRun('UPDATE admin_users SET totp_backup_codes = ?, updated_at = ? WHERE id = ?', [
          recovery.remainingHashesJson,
          nowSql(),
          admin.id,
        ]);
      }
    }

    if (!verifiedMethod) {
      await logUserActivity(
        admin.id,
        'admin',
        'admin_2fa_failed',
        'Invalid 2FA authenticator or recovery code submitted',
        req.ip || ''
      );
      return res.status(401).json({ error: 'Invalid 2FA authenticator or recovery code.' });
    }

    const sessionExpiresAt = await createSession(admin.id, 'admin', req, res);
    await logUserActivity(
      admin.id,
      'admin',
      'admin_login_2fa',
      `Signed in to admin console with 2FA (${verifiedMethod})`,
      req.ip || ''
    );
    return res.json({
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        twoFactorEnabled: true,
      },
      usedRecoveryCode: verifiedMethod === 'recovery',
      sessionExpiresAt,
      sessionTimeoutSeconds: ADMIN_SESSION_TIMEOUT_SECONDS,
    });
  })
);

router.post(
  '/admin/logout',
  verifyCsrf,
  asyncHandler(async (req, res) => {
    const sid = req.cookies?.[ADMIN_COOKIE];
    if (sid) {
      await dbRun('DELETE FROM sessions WHERE id = ?', [sid]);
    }
    const opts = getCookieOptions(req, true, ADMIN_SESSION_TIMEOUT_MS);
    res.clearCookie(ADMIN_COOKIE, { path: '/', sameSite: opts.sameSite, secure: opts.secure });
    res.json({ ok: true });
  })
);

router.get('/admin/me', requireAdmin, (req: AuthedRequest, res) => {
  res.json({
    admin: req.authAdmin,
    sessionExpiresAt: req.adminSessionExpiresAt || null,
    sessionTimeoutSeconds: ADMIN_SESSION_TIMEOUT_SECONDS,
  });
});

router.post(
  '/admin/session-ping',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req: AuthedRequest, res) => {
    if (!req.adminSessionId) {
      return res.status(401).json({ error: 'Administrator session expired.', sessionExpired: true });
    }
    const expiresAt = await refreshSessionExpiry(
      req.adminSessionId,
      ADMIN_COOKIE,
      'admin',
      req,
      res
    );
    return res.json({
      ok: true,
      sessionExpiresAt: expiresAt,
      sessionTimeoutSeconds: ADMIN_SESSION_TIMEOUT_SECONDS,
    });
  })
);

// Admin Two-Factor Authentication (RFC 6238 TOTP) Setup & Management
router.get(
  '/admin/2fa/status',
  requireAdmin,
  asyncHandler(async (req: AuthedRequest, res) => {
    const row = await dbGet<{ totp_enabled: number; totp_backup_codes: string | null }>(
      'SELECT totp_enabled, totp_backup_codes FROM admin_users WHERE id = ?',
      [req.authAdmin!.id]
    );
    const recoveryRemaining = parseRecoveryHashes(row?.totp_backup_codes).length;
    res.json({
      enabled: Boolean(row?.totp_enabled),
      recoveryCodesRemaining: recoveryRemaining,
    });
  })
);

router.post(
  '/admin/2fa/setup',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req: AuthedRequest, res) => {
    const secret = generateTotpSecret(20);
    const issuer = 'CreateBio Admin';
    const otpauthUri = buildOtpAuthUri(req.authAdmin!.email, secret, issuer);
    const setupToken = await createSignedTimedPayload(
      { kind: 'admin_2fa_setup', adminId: req.authAdmin!.id, secret },
      15 * 60 * 1000
    );
    res.json({
      secret,
      otpauthUri,
      setupToken,
      issuer,
    });
  })
);

router.post(
  '/admin/2fa/enable',
  rateLimit('admin-2fa', 12, 15 * 60 * 1000),
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { setupToken, code, currentPassword } = req.body || {};
    if (!setupToken || !code || !currentPassword) {
      return res.status(400).json({
        error: 'Current admin password, setup token, and 6-digit authenticator code are required.',
      });
    }

    const adminRow = await dbGet<{ id: number; password_hash: string }>(
      'SELECT id, password_hash FROM admin_users WHERE id = ?',
      [req.authAdmin!.id]
    );
    if (!adminRow || !(await bcrypt.compare(String(currentPassword), adminRow.password_hash))) {
      return res.status(401).json({ error: 'Current administrator password is incorrect.' });
    }

    const setupPayload = await verifySignedTimedPayload<{
      kind: string;
      adminId: number;
      secret: string;
      exp: number;
    }>(String(setupToken));
    if (
      !setupPayload ||
      setupPayload.kind !== 'admin_2fa_setup' ||
      setupPayload.adminId !== req.authAdmin!.id ||
      !setupPayload.secret
    ) {
      return res.status(400).json({
        error: '2FA setup session expired or invalid. Please click Set Up 2FA again.',
      });
    }

    if (!verifyTotpCode(setupPayload.secret, String(code), 1)) {
      return res.status(400).json({
        error: 'The 6-digit authenticator code did not match. Verify your device clock and try again.',
      });
    }

    const { plaintext, hashes } = generateRecoveryCodes(8);
    await dbRun(
      'UPDATE admin_users SET totp_secret = ?, totp_enabled = 1, totp_backup_codes = ?, updated_at = ? WHERE id = ?',
      [setupPayload.secret, JSON.stringify(hashes), nowSql(), req.authAdmin!.id]
    );
    await logUserActivity(
      req.authAdmin!.id,
      'admin',
      'admin_2fa_enabled',
      'Administrator enabled TOTP 2FA',
      req.ip || ''
    );
    return res.json({
      ok: true,
      enabled: true,
      recoveryCodes: plaintext,
      recoveryCodesRemaining: plaintext.length,
    });
  })
);

router.post(
  '/admin/2fa/regenerate-recovery-codes',
  rateLimit('admin-2fa', 8, 15 * 60 * 1000),
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { code } = req.body || {};
    const adminRow = await dbGet<{ totp_enabled: number; totp_secret: string | null }>(
      'SELECT totp_enabled, totp_secret FROM admin_users WHERE id = ?',
      [req.authAdmin!.id]
    );
    if (!adminRow?.totp_enabled || !adminRow.totp_secret) {
      return res.status(400).json({ error: 'Two-factor authentication is not currently enabled.' });
    }
    if (!verifyTotpCode(adminRow.totp_secret, String(code || ''), 1)) {
      return res.status(401).json({ error: 'Valid 6-digit authenticator code required.' });
    }
    const { plaintext, hashes } = generateRecoveryCodes(8);
    await dbRun('UPDATE admin_users SET totp_backup_codes = ?, updated_at = ? WHERE id = ?', [
      JSON.stringify(hashes),
      nowSql(),
      req.authAdmin!.id,
    ]);
    await logUserActivity(
      req.authAdmin!.id,
      'admin',
      'admin_2fa_recovery_regenerated',
      'Regenerated admin 2FA recovery codes',
      req.ip || ''
    );
    return res.json({
      ok: true,
      recoveryCodes: plaintext,
      recoveryCodesRemaining: plaintext.length,
    });
  })
);

router.post(
  '/admin/2fa/disable',
  rateLimit('admin-2fa', 8, 15 * 60 * 1000),
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { currentPassword, code } = req.body || {};
    if (!currentPassword || !code) {
      return res.status(400).json({
        error: 'Current admin password and 2FA code (or recovery code) are required to disable 2FA.',
      });
    }
    const adminRow = await dbGet<{
      id: number;
      password_hash: string;
      totp_enabled: number;
      totp_secret: string | null;
      totp_backup_codes: string | null;
    }>(
      'SELECT id, password_hash, totp_enabled, totp_secret, totp_backup_codes FROM admin_users WHERE id = ?',
      [req.authAdmin!.id]
    );
    if (!adminRow || !(await bcrypt.compare(String(currentPassword), adminRow.password_hash))) {
      return res.status(401).json({ error: 'Current administrator password is incorrect.' });
    }
    if (adminRow.totp_enabled && adminRow.totp_secret) {
      const validTotp = verifyTotpCode(adminRow.totp_secret, String(code), 1);
      const validRecovery = validTotp
        ? { valid: true }
        : verifyAndConsumeRecoveryCode(adminRow.totp_backup_codes, String(code));
      if (!validTotp && !validRecovery.valid) {
        return res.status(401).json({ error: 'Invalid 2FA authenticator or recovery code.' });
      }
    }

    await dbRun(
      'UPDATE admin_users SET totp_secret = NULL, totp_enabled = 0, totp_backup_codes = NULL, updated_at = ? WHERE id = ?',
      [nowSql(), req.authAdmin!.id]
    );
    await logUserActivity(
      req.authAdmin!.id,
      'admin',
      'admin_2fa_disabled',
      'Administrator disabled TOTP 2FA',
      req.ip || ''
    );
    return res.json({ ok: true, enabled: false });
  })
);

// Admin Dashboard & Management APIs
router.get(
  '/admin/dashboard',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const totalUsers = Number((await dbGet<{ c: number }>('SELECT COUNT(*) as c FROM users'))?.c || 0);
    const totalBiodatas = Number(
      (await dbGet<{ c: number }>('SELECT COUNT(*) as c FROM biodata_profiles'))?.c || 0
    );
    const dailyBiodatas = Number(
      (
        await dbGet<{ c: number }>(
          'SELECT COUNT(*) as c FROM biodata_profiles WHERE DATE(created_at) = DATE(?)',
          [todaySql()]
        )
      )?.c || 0
    );
    const premiumMembers = Number(
      (await dbGet<{ c: number }>("SELECT COUNT(*) as c FROM users WHERE plan = 'premium'"))?.c || 0
    );
    const revenueRow = await dbGet<{ total: number }>(
      "SELECT COALESCE(SUM(amount_paise), 0) as total FROM payments WHERE status = 'captured'"
    );
    const totalAiRequests = Number(
      (await dbGet<{ c: number }>('SELECT COUNT(*) as c FROM ai_usage'))?.c || 0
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
    const faqs = await dbAll('SELECT id, question, answer, category, sort_order FROM faqs ORDER BY sort_order ASC');
    const ads = await dbAll(
      'SELECT id, slot_key, slot_name, ad_client, ad_slot_id, is_enabled FROM ad_placements'
    );
    const payments = await dbAll(
      `SELECT p.id, p.user_id, u.email as user_email, p.razorpay_order_id, p.razorpay_payment_id,
              p.amount_paise, p.currency, p.plan_code, p.status, p.is_test_mode, p.created_at
       FROM payments p LEFT JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 100`
    );
    const messages = await dbAll(
      'SELECT id, name, email, subject, message, status, created_at FROM contact_messages ORDER BY id DESC LIMIT 100'
    );

    res.json({
      stats: {
        totalUsers,
        totalBiodatas,
        dailyBiodatas,
        premiumMembers,
        revenuePaise: Number(revenueRow?.total || 0),
        totalAiRequests,
      },
      users,
      templates,
      settings,
      faqs,
      ads,
      payments,
      messages,
    });
  })
);

// Admin Backup & Storage Management Endpoints
router.get(
  '/admin/backups',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const overview = await getAdminBackupOverview();
    res.json(overview);
  })
);

router.post(
  '/admin/backups/run',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const type = ['full', 'database', 'uploads'].includes(req.body?.backupType)
      ? (req.body.backupType as 'full' | 'database' | 'uploads')
      : 'full';
    const log = await runAutomatedBackup('manual', type);
    const overview = await getAdminBackupOverview();
    return res.status(log.status === 'success' ? 201 : 500).json({
      ok: log.status === 'success',
      log,
      ...overview,
    });
  })
);

router.post(
  '/admin/backups/:id/verify',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await dbGet<BackupLogRow>('SELECT * FROM backup_logs WHERE id = ?', [id]);
    if (!row || !row.archive_name) {
      return res.status(404).json({ error: 'Backup record not found.' });
    }
    const baseDir = getBackupsBaseDir();
    const resolved = path.resolve(baseDir, path.basename(row.archive_name));
    if (!resolved.startsWith(baseDir + path.sep)) {
      return res.status(400).json({ error: 'Invalid archive path.' });
    }
    const check = verifyEncryptedBackupFileOnDisk(resolved);
    const checksumMatches = check.valid && (!row.sha256_checksum || check.sha256 === row.sha256_checksum);
    await dbRun('UPDATE backup_logs SET verified = ? WHERE id = ?', [checksumMatches ? 1 : 0, id]);
    return res.json({
      ok: checksumMatches,
      valid: checksumMatches,
      sha256: check.sha256,
      sizeBytes: check.sizeBytes,
      error: checksumMatches ? undefined : check.error || 'SHA-256 checksum mismatch.',
    });
  })
);

router.get(
  '/admin/backups/:id/download',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await dbGet<BackupLogRow>('SELECT * FROM backup_logs WHERE id = ?', [id]);
    if (!row || !row.archive_name) {
      return res.status(404).json({ error: 'Backup archive not found.' });
    }
    const baseDir = getBackupsBaseDir();
    const safeName = path.basename(row.archive_name);
    const resolved = path.resolve(baseDir, safeName);
    if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
      return res.status(404).json({ error: 'Encrypted archive file not found on disk.' });
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    return res.sendFile(resolved);
  })
);

router.post(
  '/admin/backups/alerts/acknowledge',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    await dbRun("UPDATE backup_logs SET alert_acknowledged = 1 WHERE status = 'failed'");
    return res.json({ ok: true });
  })
);

router.post(
  '/admin/integrity-check',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const report = await runDataIntegrityCheck();
    return res.json(report);
  })
);

router.post(
  '/admin/users',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { name, email, password, plan, aiCreditsUsed } = req.body || {};
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPassword = String(password || '');
    const cleanPlan = plan === 'premium' ? 'premium' : 'free';
    const credits = Math.max(0, Number(aiCreditsUsed || 0) || 0);

    if (!cleanName || !cleanEmail || !rawPassword) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (rawPassword.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const existing = await dbGet('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const hash = await bcrypt.hash(rawPassword, 12);
    const result = await dbRun(
      'INSERT INTO users (name, email, password_hash, plan, ai_credits_used, consent_given) VALUES (?, ?, ?, ?, ?, 1)',
      [cleanName, cleanEmail, hash, cleanPlan, credits]
    );

    const userId = result.lastInsertId;
    const created = await dbGet(
      `SELECT u.id, u.name, u.email, u.plan, u.ai_credits_used, u.created_at,
              0 as biodata_count
       FROM users u WHERE u.id = ?`,
      [userId]
    );
    await logUserActivity(userId, 'admin', 'admin_create_user', `Created user ${cleanEmail}`, req.ip || '');
    return res.status(201).json({ user: created });
  })
);

router.patch(
  '/admin/users/:id',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await dbGet<{ id: number; email: string }>(
      'SELECT id, email FROM users WHERE id = ?',
      [id]
    );
    if (!existing) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const { name, email, plan, resetCredits, aiCreditsUsed, newPassword, revokeSessions } =
      req.body || {};

    if (typeof name === 'string' && name.trim()) {
      await dbRun('UPDATE users SET name = ?, updated_at = ? WHERE id = ?', [
        name.trim(),
        nowSql(),
        id,
      ]);
    }

    if (typeof email === 'string' && email.trim()) {
      const cleanEmail = email.trim().toLowerCase();
      if (!isValidEmail(cleanEmail)) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
      }
      const conflict = await dbGet('SELECT id FROM users WHERE email = ? AND id != ?', [
        cleanEmail,
        id,
      ]);
      if (conflict) {
        return res.status(409).json({ error: 'Another user already uses this email address.' });
      }
      await dbRun('UPDATE users SET email = ?, updated_at = ? WHERE id = ?', [
        cleanEmail,
        nowSql(),
        id,
      ]);
    }

    if (plan && ['free', 'premium'].includes(plan)) {
      await dbRun('UPDATE users SET plan = ?, updated_at = ? WHERE id = ?', [plan, nowSql(), id]);
    }

    if (resetCredits) {
      await dbRun('UPDATE users SET ai_credits_used = 0, updated_at = ? WHERE id = ?', [nowSql(), id]);
    } else if (typeof aiCreditsUsed === 'number' && !Number.isNaN(aiCreditsUsed)) {
      await dbRun('UPDATE users SET ai_credits_used = ?, updated_at = ? WHERE id = ?', [
        Math.max(0, Math.floor(aiCreditsUsed)),
        nowSql(),
        id,
      ]);
    }

    if (typeof newPassword === 'string' && newPassword.length > 0) {
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      }
      const hash = await bcrypt.hash(newPassword, 12);
      await dbRun('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [
        hash,
        nowSql(),
        id,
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
  '/admin/users/:id',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await dbGet('SELECT id FROM users WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const files = await listUserFiles(id);
    for (const f of files) {
      await deleteUserFile(f.id, id);
    }
    await dbRun("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'", [id]);
    await dbRun('DELETE FROM users WHERE id = ?', [id]);
    return res.json({ ok: true });
  })
);

router.patch(
  '/admin/templates/:id',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const { tier, isActive } = req.body || {};
    if (tier && ['free', 'premium'].includes(tier)) {
      await dbRun('UPDATE templates SET tier = ?, updated_at = ? WHERE id = ?', [
        tier,
        nowSql(),
        id,
      ]);
    }
    if (typeof isActive === 'boolean') {
      await dbRun('UPDATE templates SET is_active = ?, updated_at = ? WHERE id = ?', [
        isActive ? 1 : 0,
        nowSql(),
        id,
      ]);
    }
    return res.json({ ok: true });
  })
);

router.put(
  '/admin/settings',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const updates = req.body || {};
    const allowedKeys = new Set([
      'site_name',
      'tagline',
      'hero_headline',
      'hero_subheadline',
      'currency',
      'currency_symbol',
      'free_price',
      'premium_monthly_price',
      'premium_lifetime_price',
      'free_ai_limit',
      'premium_ai_limit',
      'free_max_biodatas',
      'premium_max_biodatas',
      'adsense_global_enabled',
      'adsense_publisher_id',
      'ga_enabled',
      'ga_measurement_id',
      'gsc_verification_code',
      'gsc_html_file_token',
      'razorpay_mode',
      'support_email',
      'whatsapp_enabled',
      'whatsapp_number',
      'whatsapp_message',
    ]);
    for (const [k, rawVal] of Object.entries(updates)) {
      if (!allowedKeys.has(k)) continue;
      let val = String(rawVal ?? '').trim();
      if (k === 'whatsapp_number') {
        val = val.replace(/\D/g, '');
        if (val && (val.length < 7 || val.length > 15)) {
          return res.status(400).json({
            error: 'WhatsApp number must include country code (7 to 15 digits, e.g. 919876543210).',
          });
        }
      }
      if (k === 'whatsapp_enabled') {
        val = val === '0' ? '0' : '1';
      }
      if (k === 'whatsapp_message') {
        val = val.slice(0, 300);
      }
      if (k === 'ga_measurement_id' && val) {
        val = val.toUpperCase().replace(/[^A-Z0-9-]/g, '');
        if (!/^(G|GT|AW)-[A-Z0-9]{4,20}$/.test(val)) {
          return res.status(400).json({
            error: 'Invalid Google Analytics Measurement ID format (expected e.g. G-XXXXXXXXXX).',
          });
        }
      }
      if (k === 'gsc_verification_code' && val) {
        const metaMatch = /content\s*=\s*["']([^"']+)["']/i.exec(val);
        if (metaMatch) val = metaMatch[1].trim();
        val = val.replace(/^google-site-verification=/i, '').replace(/[^A-Za-z0-9._-]/g, '');
      }
      if (k === 'gsc_html_file_token' && val) {
        val = val.replace(/^.*\/+/, '').replace(/^google/i, '').replace(/\.html$/i, '');
        val = val.replace(/[^A-Za-z0-9_-]/g, '');
      }
      await upsertSetting(k, val);
    }
    return res.json({ ok: true });
  })
);

router.post(
  '/admin/faqs',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { question, answer, category, sort_order } = req.body || {};
    if (!question || !answer) {
      return res.status(400).json({ error: 'Question and answer are required.' });
    }
    const result = await dbRun(
      'INSERT INTO faqs (question, answer, category, sort_order) VALUES (?, ?, ?, ?)',
      [String(question), String(answer), String(category || 'General'), Number(sort_order || 10)]
    );
    return res.status(201).json({ id: result.lastInsertId });
  })
);

router.delete(
  '/admin/faqs/:id',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    await dbRun('DELETE FROM faqs WHERE id = ?', [Number(req.params.id)]);
    return res.json({ ok: true });
  })
);

router.patch(
  '/admin/ads/:id',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { is_enabled, ad_client, ad_slot_id } = req.body || {};
    await dbRun(
      `UPDATE ad_placements
       SET is_enabled = ?, ad_client = ?, ad_slot_id = ?, updated_at = ?
       WHERE id = ?`,
      [is_enabled ? 1 : 0, String(ad_client || ''), String(ad_slot_id || ''), nowSql(), id]
    );
    return res.json({ ok: true });
  })
);

router.patch(
  '/admin/payments/:id',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body || {};
    if (!['captured', 'failed', 'refunded'].includes(status)) {
      return res.status(400).json({ error: 'Invalid payment status.' });
    }
    await dbRun('UPDATE payments SET status = ?, updated_at = ? WHERE id = ?', [
      status,
      nowSql(),
      id,
    ]);
    if (status === 'refunded') {
      const p = await dbGet<{ user_id: number }>('SELECT user_id FROM payments WHERE id = ?', [id]);
      if (p) {
        await dbRun("UPDATE users SET plan = 'free', updated_at = ? WHERE id = ?", [
          nowSql(),
          p.user_id,
        ]);
      }
    }
    return res.json({ ok: true });
  })
);

router.patch(
  '/admin/messages/:id',
  verifyCsrf,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body || {};
    if (!['new', 'reviewed', 'resolved'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status.' });
    }
    await dbRun('UPDATE contact_messages SET status = ? WHERE id = ?', [status, id]);
    return res.json({ ok: true });
  })
);

export default router;
