import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import express, { NextFunction, Request, Response } from 'express';
import db, { getSettingsMap } from './db';
import { generateBiodataCopy } from './gemini';
import type { AiLanguage, AiStyleTone, AiTaskType, BiodataContent } from '../types/biodata';

const router = express.Router();

const SESSION_COOKIE = 'cb_session';
const ADMIN_COOKIE = 'cb_admin_session';
const CSRF_COOKIE = 'cb_csrf';
const SESSION_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes
const SESSION_TIMEOUT_SECONDS = 10 * 60;
const CSRF_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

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

function getCsrfSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (cachedCsrfSecret) {
    return cachedCsrfSecret;
  }
  const row = db
    .prepare("SELECT setting_value FROM website_settings WHERE setting_key = 'internal_csrf_secret'")
    .get() as { setting_value: string } | undefined;
  if (row?.setting_value && row.setting_value.length >= 32) {
    cachedCsrfSecret = row.setting_value;
    return cachedCsrfSecret;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare(
    `INSERT INTO website_settings (setting_key, setting_value, updated_at)
     VALUES ('internal_csrf_secret', ?, datetime('now'))
     ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value`
  ).run(generated);
  cachedCsrfSecret = generated;
  return generated;
}

function createSignedCsrfToken(): string {
  const nonce = crypto.randomBytes(24).toString('hex');
  const sig = crypto.createHmac('sha256', getCsrfSecret()).update(nonce).digest('hex');
  return `${nonce}.${sig}`;
}

function verifySignedCsrfToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [nonce, sig] = parts;
  if (!nonce || !sig || nonce.length < 32) return false;
  const expected = crypto.createHmac('sha256', getCsrfSecret()).update(nonce).digest('hex');
  if (sig.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

function isRequestHttps(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || proto.includes('https') || (process.env.APP_URL || '').startsWith('https://');
}

function getCookieOptions(req: Request, httpOnly: boolean, maxAgeMs = SESSION_TIMEOUT_MS) {
  const isHttps = isRequestHttps(req);
  return {
    httpOnly,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    secure: isHttps,
    path: '/',
    maxAge: maxAgeMs,
  };
}

function getOrCreateCsrfToken(req: Request, res: Response): string {
  const existing = req.cookies?.[CSRF_COOKIE];
  if (typeof existing === 'string' && verifySignedCsrfToken(existing)) {
    return existing;
  }
  const token = createSignedCsrfToken();
  res.cookie(CSRF_COOKIE, token, getCookieOptions(req, false, CSRF_COOKIE_MAX_AGE_MS));
  return token;
}

function verifyCsrf(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }
  const cookieToken = typeof req.cookies?.[CSRF_COOKIE] === 'string' ? req.cookies[CSRF_COOKIE] : '';
  const headerToken = typeof req.headers['x-csrf-token'] === 'string' ? req.headers['x-csrf-token'] : '';
  if (!headerToken) {
    return res.status(403).json({ error: 'Invalid or missing CSRF verification token.' });
  }
  if (cookieToken) {
    if (cookieToken !== headerToken) {
      return res.status(403).json({ error: 'Invalid or missing CSRF verification token.' });
    }
    if (verifySignedCsrfToken(headerToken) || headerToken.length >= 32) {
      return next();
    }
    return res.status(403).json({ error: 'Invalid or missing CSRF verification token.' });
  }
  // Fallback when proxy or iframe strips third-party cookies: verify server-signed HMAC token
  if (!verifySignedCsrfToken(headerToken)) {
    return res.status(403).json({ error: 'Invalid or missing CSRF verification token.' });
  }
  return next();
}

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
  };
  adminSessionId?: string;
  adminSessionExpiresAt?: string;
}

function createSession(
  subjectId: number,
  subjectType: 'user' | 'admin',
  req: Request,
  res: Response
): string {
  const nowIso = new Date().toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso);

  const sessionId = crypto.randomBytes(32).toString('hex');
  const csrfToken = createSignedCsrfToken();
  const expiresAt = new Date(Date.now() + SESSION_TIMEOUT_MS).toISOString();

  db.prepare(
    'INSERT INTO sessions (id, subject_id, subject_type, csrf_token, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).run(sessionId, subjectId, subjectType, csrfToken, expiresAt);

  const cookieName = subjectType === 'admin' ? ADMIN_COOKIE : SESSION_COOKIE;
  res.cookie(cookieName, sessionId, getCookieOptions(req, true, SESSION_TIMEOUT_MS));
  res.cookie(CSRF_COOKIE, csrfToken, getCookieOptions(req, false, CSRF_COOKIE_MAX_AGE_MS));
  return expiresAt;
}

function refreshSessionExpiry(
  sessionId: string,
  cookieName: string,
  req: Request,
  res: Response
): string {
  const expiresAt = new Date(Date.now() + SESSION_TIMEOUT_MS).toISOString();
  db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').run(expiresAt, sessionId);
  res.cookie(cookieName, sessionId, getCookieOptions(req, true, SESSION_TIMEOUT_MS));
  return expiresAt;
}

function attachUser(req: AuthedRequest, res: Response, next: NextFunction) {
  const sid = req.cookies?.[SESSION_COOKIE];
  if (sid) {
    const sess = db
      .prepare(
        `SELECT subject_id, expires_at FROM sessions WHERE id = ? AND subject_type = 'user'`
      )
      .get(sid) as { subject_id: number; expires_at: string } | undefined;
    if (sess) {
      if (new Date(sess.expires_at).getTime() > Date.now()) {
        const user = db
          .prepare(
            'SELECT id, name, email, plan, ai_credits_used, consent_given, created_at FROM users WHERE id = ?'
          )
          .get(sess.subject_id) as AuthedRequest['authUser'] | undefined;
        if (user) {
          req.authUser = user;
          req.userSessionId = sid;
          req.userSessionExpiresAt = sess.expires_at;
        }
      } else {
        db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
        const opts = getCookieOptions(req, true, SESSION_TIMEOUT_MS);
        res.clearCookie(SESSION_COOKIE, { path: '/', sameSite: opts.sameSite, secure: opts.secure });
        req.userSessionExpired = true;
      }
    }
  }
  next();
}

function requireUser(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    if (req.userSessionExpired) {
      return res.status(401).json({
        error: 'Your session expired after 10 minutes of inactivity. Please sign in again.',
        sessionExpired: true,
      });
    }
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  return next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const sid = req.cookies?.[ADMIN_COOKIE];
  if (!sid) {
    return res.status(401).json({ error: 'Administrator authentication required.' });
  }
  const sess = db
    .prepare(
      `SELECT subject_id, expires_at FROM sessions WHERE id = ? AND subject_type = 'admin'`
    )
    .get(sid) as { subject_id: number; expires_at: string } | undefined;
  if (!sess) {
    return res.status(401).json({ error: 'Administrator session expired.' });
  }
  if (new Date(sess.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
    const opts = getCookieOptions(req, true, SESSION_TIMEOUT_MS);
    res.clearCookie(ADMIN_COOKIE, { path: '/', sameSite: opts.sameSite, secure: opts.secure });
    return res.status(401).json({
      error: 'Administrator session expired after 10 minutes of inactivity. Please sign in again.',
      sessionExpired: true,
    });
  }
  const admin = db
    .prepare('SELECT id, name, email, role FROM admin_users WHERE id = ?')
    .get(sess.subject_id) as AuthedRequest['authAdmin'] | undefined;
  if (!admin) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  req.authAdmin = admin;
  req.adminSessionId = sid;
  req.adminSessionExpiresAt = sess.expires_at;
  return next();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

router.use(attachUser);

// Health & CSRF
router.get('/health', (_req, res) => {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  res.json({
    status: 'ok',
    service: 'createbio.store',
    geminiConfigured: Boolean(key && key !== 'MY_GEMINI_API_KEY'),
  });
});

router.get('/auth/csrf', (req, res) => {
  const token = getOrCreateCsrfToken(req, res);
  res.json({ csrfToken: token });
});

// Public Configuration (Pricing, Site Copy, FAQs, Ads)
router.get('/config', (_req, res) => {
  const s = getSettingsMap();
  const faqs = db
    .prepare('SELECT id, question, answer, category, sort_order FROM faqs ORDER BY sort_order ASC, id ASC')
    .all();
  const ads = db
    .prepare('SELECT id, slot_key, slot_name, ad_client, ad_slot_id, is_enabled FROM ad_placements')
    .all() as Array<{
    id: number;
    slot_key: string;
    slot_name: string;
    ad_client: string;
    ad_slot_id: string;
    is_enabled: number;
  }>;

  res.json({
    site: {
      siteName: s.site_name || 'CreateBio',
      domain: s.site_domain || 'https://createbio.store',
      tagline: s.tagline || 'Your Story. Your Biodata. Beautifully Created.',
      heroHeadline: s.hero_headline || 'Your Story. Your Biodata. Beautifully Created.',
      heroSubheadline: s.hero_subheadline || '',
      supportEmail: s.support_email || 'support@createbio.store',
      razorpayMode: s.razorpay_mode || 'test',
      adsenseGlobalEnabled: s.adsense_global_enabled === '1',
      adsensePublisherId: s.adsense_publisher_id || '',
      gaEnabled:
        s.ga_enabled !== undefined
          ? s.ga_enabled === '1'
          : true,
      gaMeasurementId: s.ga_measurement_id || process.env.GA_MEASUREMENT_ID || 'G-QZXZEYDCM3',
      gscVerificationCode:
        s.gsc_verification_code ||
        process.env.GSC_VERIFICATION_CODE ||
        'EJFxlagt7XP9E0DbvBeJtDR5T-KKZmH9sT3pdAImmoQ',
      gscHtmlFileToken:
        s.gsc_html_file_token || process.env.GSC_HTML_FILE_TOKEN || '',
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
});

// Templates (Public read)
router.get('/templates', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, slug, name, category, tier, layout, motif, description,
              primary_color as primaryColor, accent_color as accentColor,
              background_color as backgroundColor, surface_color as surfaceColor,
              text_color as textColor, muted_color as mutedColor,
              font_heading as fontHeading, font_body as fontBody,
              is_active as isActive
       FROM templates WHERE is_active = 1 ORDER BY id ASC`
    )
    .all() as Array<Record<string, unknown>>;
  res.json({
    templates: rows.map((r) => ({ ...r, isActive: Boolean(r.isActive) })),
  });
});

// Contact Us (Public with rate limit & CSRF)
router.post('/contact', rateLimit('contact', 8, 10 * 60 * 1000), verifyCsrf, (req, res) => {
  const { name, email, subject, message } = req.body || {};
  if (!name || !email || !subject || !message) {
    return res.status(400).json({ error: 'All fields are required.' });
  }
  if (!isValidEmail(String(email))) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  db.prepare(
    'INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)'
  ).run(
    String(name).trim().slice(0, 120),
    String(email).trim().slice(0, 160),
    String(subject).trim().slice(0, 180),
    String(message).trim().slice(0, 3000)
  );
  return res.json({
    ok: true,
    message: 'Your inquiry has been received. Our support team will respond shortly.',
  });
});

// User Auth
router.get('/auth/me', (req: AuthedRequest, res) => {
  if (!req.authUser) {
    return res.json({
      user: null,
      sessionExpiresAt: null,
      sessionTimeoutSeconds: SESSION_TIMEOUT_SECONDS,
      sessionExpired: Boolean(req.userSessionExpired),
    });
  }
  const s = getSettingsMap();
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
    sessionTimeoutSeconds: SESSION_TIMEOUT_SECONDS,
    sessionExpired: false,
  });
});

router.post('/auth/session-ping', verifyCsrf, requireUser, (req: AuthedRequest, res) => {
  if (!req.userSessionId) {
    return res.status(401).json({ error: 'Authentication required.', sessionExpired: true });
  }
  const expiresAt = refreshSessionExpiry(req.userSessionId, SESSION_COOKIE, req, res);
  return res.json({
    ok: true,
    sessionExpiresAt: expiresAt,
    sessionTimeoutSeconds: SESSION_TIMEOUT_SECONDS,
  });
});

router.post('/auth/register', rateLimit('auth', 20, 15 * 60 * 1000), verifyCsrf, async (req, res) => {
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
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }
  const hash = await bcrypt.hash(String(password), 12);
  const result = db
    .prepare(
      'INSERT INTO users (name, email, password_hash, plan, consent_given) VALUES (?, ?, ?, ?, ?)'
    )
    .run(String(name).trim().slice(0, 120), normalizedEmail, hash, 'free', 1);

  const userId = Number(result.lastInsertRowid);
  const sessionExpiresAt = createSession(userId, 'user', req, res);
  const s = getSettingsMap();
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
    sessionTimeoutSeconds: SESSION_TIMEOUT_SECONDS,
  });
});

router.post('/auth/login', rateLimit('auth', 25, 15 * 60 * 1000), verifyCsrf, async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const normalizedEmail = String(email).trim().toLowerCase();
  const row = db
    .prepare(
      'SELECT id, name, email, password_hash, plan, ai_credits_used, consent_given, created_at FROM users WHERE email = ?'
    )
    .get(normalizedEmail) as
    | {
        id: number;
        name: string;
        email: string;
        password_hash: string;
        plan: 'free' | 'premium';
        ai_credits_used: number;
        consent_given: number;
        created_at: string;
      }
    | undefined;

  if (!row) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  const ok = await bcrypt.compare(String(password), row.password_hash);
  if (!ok) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  const sessionExpiresAt = createSession(row.id, 'user', req, res);
  const s = getSettingsMap();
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
    sessionTimeoutSeconds: SESSION_TIMEOUT_SECONDS,
  });
});

router.post('/auth/logout', verifyCsrf, (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE];
  if (sid) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
  }
  const opts = getCookieOptions(req, true);
  res.clearCookie(SESSION_COOKIE, { path: '/', sameSite: opts.sameSite, secure: opts.secure });
  res.json({ ok: true });
});

router.post(
  '/auth/forgot-password',
  rateLimit('auth', 10, 15 * 60 * 1000),
  verifyCsrf,
  (req, res) => {
    const { email } = req.body || {};
    if (!email || !isValidEmail(String(email))) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const user = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    let previewToken: string | undefined;
    if (user) {
      const rawToken = crypto.randomBytes(20).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      db.prepare('INSERT INTO password_resets (email, token_hash, expires_at) VALUES (?, ?, ?)').run(
        normalizedEmail,
        tokenHash,
        expiresAt
      );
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
  }
);

router.post(
  '/auth/reset-password',
  rateLimit('auth', 15, 15 * 60 * 1000),
  verifyCsrf,
  async (req, res) => {
    const { email, token, newPassword } = req.body || {};
    if (!email || !token || !newPassword) {
      return res.status(400).json({ error: 'Email, reset token, and new password are required.' });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const tokenHash = crypto.createHash('sha256').update(String(token).trim()).digest('hex');
    const resetRow = db
      .prepare(
        `SELECT id, expires_at, used FROM password_resets
         WHERE email = ? AND token_hash = ? ORDER BY id DESC LIMIT 1`
      )
      .get(normalizedEmail, tokenHash) as
      | { id: number; expires_at: string; used: number }
      | undefined;

    if (!resetRow || resetRow.used || new Date(resetRow.expires_at).getTime() <= Date.now()) {
      return res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    }
    const newHash = await bcrypt.hash(String(newPassword), 12);
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE email = ?").run(
      newHash,
      normalizedEmail
    );
    db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(resetRow.id);
    return res.json({ ok: true, message: 'Password updated successfully. You may now sign in.' });
  }
);

router.delete('/account', verifyCsrf, requireUser, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  db.prepare("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'").run(userId);
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  const opts = getCookieOptions(req, true);
  res.clearCookie(SESSION_COOKIE, { path: '/', sameSite: opts.sameSite, secure: opts.secure });
  return res.json({ ok: true, message: 'Your account and all saved biodata records have been permanently deleted.' });
});

// Biodata Profiles CRUD (Strictly private to authenticated owner)
router.get('/biodatas', requireUser, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT id, user_id, title, template_slug, language, data_json, created_at, updated_at
       FROM biodata_profiles WHERE user_id = ? ORDER BY updated_at DESC`
    )
    .all(req.authUser!.id) as Array<{
    id: number;
    user_id: number;
    title: string;
    template_slug: string;
    language: 'English' | 'Bengali' | 'Hindi';
    data_json: string;
    created_at: string;
    updated_at: string;
  }>;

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
});

router.get('/biodatas/:id', requireUser, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const row = db
    .prepare(
      `SELECT id, user_id, title, template_slug, language, data_json, created_at, updated_at
       FROM biodata_profiles WHERE id = ? AND user_id = ?`
    )
    .get(id, req.authUser!.id) as
    | {
        id: number;
        user_id: number;
        title: string;
        template_slug: string;
        language: 'English' | 'Bengali' | 'Hindi';
        data_json: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;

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
});

router.post('/biodatas', verifyCsrf, requireUser, (req: AuthedRequest, res) => {
  const { title, templateSlug, language, data } = req.body || {};
  if (!data || typeof data !== 'object') {
    return res.status(400).json({ error: 'Biodata form data is required.' });
  }
  const s = getSettingsMap();
  const maxAllowed =
    req.authUser!.plan === 'premium'
      ? Number(s.premium_max_biodatas || 25)
      : Number(s.free_max_biodatas || 2);

  const countRow = db
    .prepare('SELECT COUNT(*) as c FROM biodata_profiles WHERE user_id = ?')
    .get(req.authUser!.id) as { c: number };
  if (countRow.c >= maxAllowed) {
    return res.status(403).json({
      error: `Your ${req.authUser!.plan} plan allows up to ${maxAllowed} saved biodata profiles. Upgrade to Premium for more.`,
    });
  }

  const tpl = db
    .prepare('SELECT tier FROM templates WHERE slug = ?')
    .get(String(templateSlug || 'classic-gold')) as { tier: string } | undefined;
  if (tpl && tpl.tier === 'premium' && req.authUser!.plan !== 'premium') {
    return res.status(403).json({
      error: 'This template requires a Premium membership. Select a Free template or upgrade.',
    });
  }

  const safeTitle =
    String(title || data?.personal?.fullName || 'Untitled Biodata').trim().slice(0, 140) ||
    'Untitled Biodata';
  const safeLang = ['English', 'Bengali', 'Hindi'].includes(language) ? language : 'English';

  const result = db
    .prepare(
      `INSERT INTO biodata_profiles (user_id, title, template_slug, language, data_json)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(
      req.authUser!.id,
      safeTitle,
      String(templateSlug || 'classic-gold'),
      safeLang,
      JSON.stringify(data)
    );

  const newId = Number(result.lastInsertRowid);
  const created = db
    .prepare(
      `SELECT id, user_id, title, template_slug, language, data_json, created_at, updated_at
       FROM biodata_profiles WHERE id = ?`
    )
    .get(newId) as {
    id: number;
    user_id: number;
    title: string;
    template_slug: string;
    language: 'English' | 'Bengali' | 'Hindi';
    data_json: string;
    created_at: string;
    updated_at: string;
  };

  return res.status(201).json({
    biodata: {
      ...created,
      data: JSON.parse(created.data_json) as BiodataContent,
    },
  });
});

router.put('/biodatas/:id', verifyCsrf, requireUser, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT id FROM biodata_profiles WHERE id = ? AND user_id = ?')
    .get(id, req.authUser!.id);
  if (!existing) {
    return res.status(404).json({ error: 'Biodata profile not found.' });
  }
  const { title, templateSlug, language, data } = req.body || {};
  if (!data || typeof data !== 'object') {
    return res.status(400).json({ error: 'Biodata form data is required.' });
  }

  const tpl = db
    .prepare('SELECT tier FROM templates WHERE slug = ?')
    .get(String(templateSlug || 'classic-gold')) as { tier: string } | undefined;
  if (tpl && tpl.tier === 'premium' && req.authUser!.plan !== 'premium') {
    return res.status(403).json({
      error: 'This template requires a Premium membership. Select a Free template or upgrade.',
    });
  }

  const safeTitle =
    String(title || data?.personal?.fullName || 'Untitled Biodata').trim().slice(0, 140) ||
    'Untitled Biodata';
  const safeLang = ['English', 'Bengali', 'Hindi'].includes(language) ? language : 'English';

  db.prepare(
    `UPDATE biodata_profiles
     SET title = ?, template_slug = ?, language = ?, data_json = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(safeTitle, String(templateSlug || 'classic-gold'), safeLang, JSON.stringify(data), id, req.authUser!.id);

  const updated = db
    .prepare(
      `SELECT id, user_id, title, template_slug, language, data_json, created_at, updated_at
       FROM biodata_profiles WHERE id = ?`
    )
    .get(id) as {
    id: number;
    user_id: number;
    title: string;
    template_slug: string;
    language: 'English' | 'Bengali' | 'Hindi';
    data_json: string;
    created_at: string;
    updated_at: string;
  };

  return res.json({
    biodata: {
      ...updated,
      data: JSON.parse(updated.data_json) as BiodataContent,
    },
  });
});

router.delete('/biodatas/:id', verifyCsrf, requireUser, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const info = db
    .prepare('DELETE FROM biodata_profiles WHERE id = ? AND user_id = ?')
    .run(id, req.authUser!.id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Biodata profile not found.' });
  }
  return res.json({ ok: true });
});

// AI Biodata Writer (Server-side Gemini API)
router.post(
  '/ai/generate',
  rateLimit('ai', 15, 60 * 1000),
  verifyCsrf,
  async (req: AuthedRequest, res) => {
    const { taskType, styleTone, language, sourceText, biodataContext, aiConsent } = req.body || {};

    if (!aiConsent) {
      return res.status(400).json({
        error: 'Explicit user consent is required before sending biodata details to the AI assistant.',
      });
    }

    const s = getSettingsMap();
    const guestKey = req.ip || 'guest';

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
      // Allow up to 3 guest trial generations per day by IP
      const trialCount = db
        .prepare(
          `SELECT COUNT(*) as c FROM ai_usage
           WHERE user_id IS NULL AND guest_key = ? AND date(created_at) = date('now')`
        )
        .get(guestKey) as { c: number };
      if (trialCount.c >= 3) {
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

      db.prepare(
        'INSERT INTO ai_usage (user_id, guest_key, task_type, style_tone, language) VALUES (?, ?, ?, ?, ?)'
      ).run(
        req.authUser ? req.authUser.id : null,
        req.authUser ? null : guestKey,
        String(taskType || 'about_me'),
        String(styleTone || 'Elegant'),
        String(language || 'English')
      );

      let updatedCreditsUsed = 0;
      if (req.authUser) {
        db.prepare('UPDATE users SET ai_credits_used = ai_credits_used + 1 WHERE id = ?').run(
          req.authUser.id
        );
        updatedCreditsUsed = req.authUser.ai_credits_used + 1;
      }

      return res.json({
        text: generatedText,
        creditsUsed: updatedCreditsUsed,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to generate biodata copy right now.';
      return res.status(502).json({ error: message });
    }
  }
);

// Razorpay Payment Integration (Server-side order creation & HMAC signature verification)
router.post('/payments/create-order', verifyCsrf, requireUser, async (req: AuthedRequest, res) => {
  const { planCode } = req.body || {};
  if (!['premium_monthly', 'premium_lifetime'].includes(planCode)) {
    return res.status(400).json({ error: 'Invalid membership plan selected.' });
  }
  const s = getSettingsMap();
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

  db.prepare(
    `INSERT INTO payments (user_id, razorpay_order_id, amount_paise, currency, plan_code, status, is_test_mode)
     VALUES (?, ?, ?, ?, ?, 'created', ?)`
  ).run(req.authUser!.id, razorpayOrderId, amountPaise, currency, planCode, testMode ? 1 : 0);

  return res.json({
    orderId: razorpayOrderId,
    amountPaise,
    currency,
    planCode,
    testMode,
    keyId: isLiveConfigured ? keyId : 'rzp_test_sandbox',
  });
});

router.post('/payments/verify', verifyCsrf, requireUser, (req: AuthedRequest, res) => {
  const { orderId, paymentId, signature, simulateFailure } = req.body || {};
  if (!orderId) {
    return res.status(400).json({ error: 'Order ID is required.' });
  }

  const paymentRow = db
    .prepare('SELECT id, user_id, plan_code, is_test_mode FROM payments WHERE razorpay_order_id = ? AND user_id = ?')
    .get(orderId, req.authUser!.id) as
    | { id: number; user_id: number; plan_code: string; is_test_mode: number }
    | undefined;

  if (!paymentRow) {
    return res.status(404).json({ error: 'Payment order not found.' });
  }

  if (simulateFailure) {
    db.prepare(
      `UPDATE payments SET status = 'failed', updated_at = datetime('now') WHERE id = ?`
    ).run(paymentRow.id);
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
      db.prepare(`UPDATE payments SET status = 'failed', updated_at = datetime('now') WHERE id = ?`).run(
        paymentRow.id
      );
      return res.status(400).json({ error: 'Payment signature verification failed.' });
    }
  }

  const finalPaymentId = paymentId || `pay_test_${crypto.randomBytes(6).toString('hex')}`;
  const finalSignature =
    signature ||
    crypto.createHmac('sha256', secret).update(`${orderId}|${finalPaymentId}`).digest('hex');

  db.prepare(
    `UPDATE payments
     SET razorpay_payment_id = ?, razorpay_signature = ?, status = 'captured', updated_at = datetime('now')
     WHERE id = ?`
  ).run(finalPaymentId, finalSignature, paymentRow.id);

  const expiresAt =
    paymentRow.plan_code === 'premium_lifetime'
      ? null
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO subscriptions (user_id, plan_code, status, expires_at)
     VALUES (?, ?, 'active', ?)`
  ).run(req.authUser!.id, paymentRow.plan_code, expiresAt);

  db.prepare(`UPDATE users SET plan = 'premium', updated_at = datetime('now') WHERE id = ?`).run(
    req.authUser!.id
  );

  return res.json({
    ok: true,
    status: 'captured',
    plan: 'premium',
    testMode: Boolean(paymentRow.is_test_mode),
  });
});

router.get('/payments/history', requireUser, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT id, razorpay_order_id, razorpay_payment_id, amount_paise, currency, plan_code, status, is_test_mode, created_at
       FROM payments WHERE user_id = ? ORDER BY id DESC`
    )
    .all(req.authUser!.id);
  res.json({ payments: rows });
});

// Admin Authentication & First-Time Setup (No hardcoded default admin password)
router.get('/admin/status', (_req, res) => {
  const row = db.prepare('SELECT COUNT(*) as c FROM admin_users').get() as { c: number };
  res.json({ needsSetup: row.c === 0 });
});

router.post('/admin/bootstrap', rateLimit('admin', 10, 15 * 60 * 1000), verifyCsrf, async (req, res) => {
  const countRow = db.prepare('SELECT COUNT(*) as c FROM admin_users').get() as { c: number };
  if (countRow.c > 0) {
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
  const result = db
    .prepare('INSERT INTO admin_users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(String(name).trim(), String(email).trim().toLowerCase(), hash, 'super_admin');

  const adminId = Number(result.lastInsertRowid);
  const sessionExpiresAt = createSession(adminId, 'admin', req, res);
  return res.status(201).json({
    admin: {
      id: adminId,
      name: String(name).trim(),
      email: String(email).trim().toLowerCase(),
      role: 'super_admin',
    },
    sessionExpiresAt,
    sessionTimeoutSeconds: SESSION_TIMEOUT_SECONDS,
  });
});

router.post('/admin/login', rateLimit('admin', 15, 15 * 60 * 1000), verifyCsrf, async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const admin = db
    .prepare('SELECT id, name, email, password_hash, role FROM admin_users WHERE email = ?')
    .get(String(email).trim().toLowerCase()) as
    | { id: number; name: string; email: string; password_hash: string; role: string }
    | undefined;
  if (!admin) {
    return res.status(401).json({ error: 'Invalid administrator credentials.' });
  }
  const ok = await bcrypt.compare(String(password), admin.password_hash);
  if (!ok) {
    return res.status(401).json({ error: 'Invalid administrator credentials.' });
  }
  const sessionExpiresAt = createSession(admin.id, 'admin', req, res);
  return res.json({
    admin: { id: admin.id, name: admin.name, email: admin.email, role: admin.role },
    sessionExpiresAt,
    sessionTimeoutSeconds: SESSION_TIMEOUT_SECONDS,
  });
});

router.post('/admin/logout', verifyCsrf, (req, res) => {
  const sid = req.cookies?.[ADMIN_COOKIE];
  if (sid) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
  }
  const opts = getCookieOptions(req, true);
  res.clearCookie(ADMIN_COOKIE, { path: '/', sameSite: opts.sameSite, secure: opts.secure });
  res.json({ ok: true });
});

router.get('/admin/me', requireAdmin, (req: AuthedRequest, res) => {
  res.json({
    admin: req.authAdmin,
    sessionExpiresAt: req.adminSessionExpiresAt || null,
    sessionTimeoutSeconds: SESSION_TIMEOUT_SECONDS,
  });
});

router.post('/admin/session-ping', verifyCsrf, requireAdmin, (req: AuthedRequest, res) => {
  if (!req.adminSessionId) {
    return res.status(401).json({ error: 'Administrator session expired.', sessionExpired: true });
  }
  const expiresAt = refreshSessionExpiry(req.adminSessionId, ADMIN_COOKIE, req, res);
  return res.json({
    ok: true,
    sessionExpiresAt: expiresAt,
    sessionTimeoutSeconds: SESSION_TIMEOUT_SECONDS,
  });
});

// Admin Dashboard & Management APIs
router.get('/admin/dashboard', requireAdmin, (_req, res) => {
  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const totalBiodatas = (
    db.prepare('SELECT COUNT(*) as c FROM biodata_profiles').get() as { c: number }
  ).c;
  const dailyBiodatas = (
    db
      .prepare("SELECT COUNT(*) as c FROM biodata_profiles WHERE date(created_at) = date('now')")
      .get() as { c: number }
  ).c;
  const premiumMembers = (
    db.prepare("SELECT COUNT(*) as c FROM users WHERE plan = 'premium'").get() as { c: number }
  ).c;
  const revenueRow = db
    .prepare("SELECT COALESCE(SUM(amount_paise), 0) as total FROM payments WHERE status = 'captured'")
    .get() as { total: number };
  const totalAiRequests = (db.prepare('SELECT COUNT(*) as c FROM ai_usage').get() as { c: number })
    .c;

  const users = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.plan, u.ai_credits_used, u.created_at,
              (SELECT COUNT(*) FROM biodata_profiles bp WHERE bp.user_id = u.id) as biodata_count
       FROM users u ORDER BY u.id DESC LIMIT 500`
    )
    .all();
  const templates = db
    .prepare(
      `SELECT id, slug, name, category, tier, layout, is_active as isActive
       FROM templates ORDER BY id ASC`
    )
    .all();
  const settings = getSettingsMap();
  const faqs = db
    .prepare('SELECT id, question, answer, category, sort_order FROM faqs ORDER BY sort_order ASC')
    .all();
  const ads = db
    .prepare('SELECT id, slot_key, slot_name, ad_client, ad_slot_id, is_enabled FROM ad_placements')
    .all();
  const payments = db
    .prepare(
      `SELECT p.id, p.user_id, u.email as user_email, p.razorpay_order_id, p.razorpay_payment_id,
              p.amount_paise, p.currency, p.plan_code, p.status, p.is_test_mode, p.created_at
       FROM payments p LEFT JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 100`
    )
    .all();
  const messages = db
    .prepare('SELECT id, name, email, subject, message, status, created_at FROM contact_messages ORDER BY id DESC LIMIT 100')
    .all();

  res.json({
    stats: {
      totalUsers,
      totalBiodatas,
      dailyBiodatas,
      premiumMembers,
      revenuePaise: revenueRow.total,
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
});

router.post('/admin/users', verifyCsrf, requireAdmin, async (req, res) => {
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

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const hash = await bcrypt.hash(rawPassword, 12);
  const result = db
    .prepare(
      'INSERT INTO users (name, email, password_hash, plan, ai_credits_used, consent_given) VALUES (?, ?, ?, ?, ?, 1)'
    )
    .run(cleanName, cleanEmail, hash, cleanPlan, credits);

  const userId = Number(result.lastInsertRowid);
  const created = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.plan, u.ai_credits_used, u.created_at,
              0 as biodata_count
       FROM users u WHERE u.id = ?`
    )
    .get(userId);
  return res.status(201).json({ user: created });
});

router.patch('/admin/users/:id', verifyCsrf, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, email FROM users WHERE id = ?').get(id) as
    | { id: number; email: string }
    | undefined;
  if (!existing) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const { name, email, plan, resetCredits, aiCreditsUsed, newPassword, revokeSessions } =
    req.body || {};

  if (typeof name === 'string' && name.trim()) {
    db.prepare("UPDATE users SET name = ?, updated_at = datetime('now') WHERE id = ?").run(
      name.trim(),
      id
    );
  }

  if (typeof email === 'string' && email.trim()) {
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    const conflict = db
      .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
      .get(cleanEmail, id);
    if (conflict) {
      return res.status(409).json({ error: 'Another user already uses this email address.' });
    }
    db.prepare("UPDATE users SET email = ?, updated_at = datetime('now') WHERE id = ?").run(
      cleanEmail,
      id
    );
  }

  if (plan && ['free', 'premium'].includes(plan)) {
    db.prepare("UPDATE users SET plan = ?, updated_at = datetime('now') WHERE id = ?").run(plan, id);
  }

  if (resetCredits) {
    db.prepare("UPDATE users SET ai_credits_used = 0, updated_at = datetime('now') WHERE id = ?").run(
      id
    );
  } else if (typeof aiCreditsUsed === 'number' && !Number.isNaN(aiCreditsUsed)) {
    db.prepare("UPDATE users SET ai_credits_used = ?, updated_at = datetime('now') WHERE id = ?").run(
      Math.max(0, Math.floor(aiCreditsUsed)),
      id
    );
  }

  if (typeof newPassword === 'string' && newPassword.length > 0) {
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    }
    const hash = await bcrypt.hash(newPassword, 12);
    db.prepare(
      "UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(hash, id);
    db.prepare("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'").run(id);
  } else if (revokeSessions) {
    db.prepare("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'").run(id);
  }

  const updated = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.plan, u.ai_credits_used, u.created_at,
              (SELECT COUNT(*) FROM biodata_profiles bp WHERE bp.user_id = u.id) as biodata_count
       FROM users u WHERE u.id = ?`
    )
    .get(id);
  return res.json({ ok: true, user: updated });
});

router.delete('/admin/users/:id', verifyCsrf, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'User not found.' });
  }
  db.prepare("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'").run(id);
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  return res.json({ ok: true });
});

router.patch('/admin/templates/:id', verifyCsrf, requireAdmin, (req, res) => {
  const id = String(req.params.id);
  const { tier, isActive } = req.body || {};
  if (tier && ['free', 'premium'].includes(tier)) {
    db.prepare("UPDATE templates SET tier = ?, updated_at = datetime('now') WHERE id = ?").run(
      tier,
      id
    );
  }
  if (typeof isActive === 'boolean') {
    db.prepare("UPDATE templates SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(
      isActive ? 1 : 0,
      id
    );
  }
  return res.json({ ok: true });
});

router.put('/admin/settings', verifyCsrf, requireAdmin, (req, res) => {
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
  ]);
  const stmt = db.prepare(
    `INSERT INTO website_settings (setting_key, setting_value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')`
  );
  for (const [k, rawVal] of Object.entries(updates)) {
    if (!allowedKeys.has(k)) continue;
    let val = String(rawVal ?? '').trim();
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
    stmt.run(k, val);
  }
  return res.json({ ok: true });
});

router.post('/admin/faqs', verifyCsrf, requireAdmin, (req, res) => {
  const { question, answer, category, sort_order } = req.body || {};
  if (!question || !answer) {
    return res.status(400).json({ error: 'Question and answer are required.' });
  }
  const result = db
    .prepare('INSERT INTO faqs (question, answer, category, sort_order) VALUES (?, ?, ?, ?)')
    .run(String(question), String(answer), String(category || 'General'), Number(sort_order || 10));
  return res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.delete('/admin/faqs/:id', verifyCsrf, requireAdmin, (req, res) => {
  db.prepare('DELETE FROM faqs WHERE id = ?').run(Number(req.params.id));
  return res.json({ ok: true });
});

router.patch('/admin/ads/:id', verifyCsrf, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { is_enabled, ad_client, ad_slot_id } = req.body || {};
  db.prepare(
    `UPDATE ad_placements
     SET is_enabled = ?, ad_client = ?, ad_slot_id = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(is_enabled ? 1 : 0, String(ad_client || ''), String(ad_slot_id || ''), id);
  return res.json({ ok: true });
});

router.patch('/admin/payments/:id', verifyCsrf, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  if (!['captured', 'failed', 'refunded'].includes(status)) {
    return res.status(400).json({ error: 'Invalid payment status.' });
  }
  db.prepare("UPDATE payments SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
    status,
    id
  );
  if (status === 'refunded') {
    const p = db.prepare('SELECT user_id FROM payments WHERE id = ?').get(id) as
      | { user_id: number }
      | undefined;
    if (p) {
      db.prepare("UPDATE users SET plan = 'free', updated_at = datetime('now') WHERE id = ?").run(
        p.user_id
      );
    }
  }
  return res.json({ ok: true });
});

router.patch('/admin/messages/:id', verifyCsrf, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  if (!['new', 'reviewed', 'resolved'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  db.prepare('UPDATE contact_messages SET status = ? WHERE id = ?').run(status, id);
  return res.json({ ok: true });
});

export default router;
