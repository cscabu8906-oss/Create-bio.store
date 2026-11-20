import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { BIODATA_TEMPLATES } from '../data/templates';

const configuredDbPath = (process.env.SQLITE_DB_PATH || process.env.DATABASE_PATH || '').trim();
const dbPath = configuredDbPath
  ? path.resolve(configuredDbPath)
  : path.resolve(process.cwd(), 'createbio.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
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
  `);

  // Seed 20 templates if empty
  const tplCount = db.prepare('SELECT COUNT(*) as c FROM templates').get() as { c: number };
  if (tplCount.c === 0) {
    const insertTpl = db.prepare(`
      INSERT INTO templates (
        id, slug, name, category, tier, layout, motif, description,
        primary_color, accent_color, background_color, surface_color,
        text_color, muted_color, font_heading, font_body, is_active
      ) VALUES (
        @id, @slug, @name, @category, @tier, @layout, @motif, @description,
        @primaryColor, @accentColor, @backgroundColor, @surfaceColor,
        @textColor, @mutedColor, @fontHeading, @fontBody, @isActive
      )
    `);
    const insertMany = db.transaction((items: typeof BIODATA_TEMPLATES) => {
      for (const item of items) {
        insertTpl.run({
          ...item,
          isActive: item.isActive ? 1 : 0,
        });
      }
    });
    insertMany(BIODATA_TEMPLATES);
  }

  // Seed website settings
  const defaultSettings: Record<string, string> = {
    site_name: 'CreateBio',
    site_domain: 'https://createbio.store',
    tagline: 'Your Story. Your Biodata. Beautifully Created.',
    hero_headline: 'Your Story. Your Biodata. Beautifully Created.',
    hero_subheadline:
      'Compose culturally respectful, print-ready A4 personal, career, and family biodatas in English, Bengali, or Hindi with curated templates and an AI writing assistant.',
    currency: 'INR',
    currency_symbol: '₹',
    free_price: '0',
    premium_monthly_price: '299',
    premium_lifetime_price: '799',
    free_ai_limit: '5',
    premium_ai_limit: '100',
    free_max_biodatas: '2',
    premium_max_biodatas: '25',
    adsense_global_enabled: '0',
    adsense_publisher_id: '',
    ga_enabled: '1',
    ga_measurement_id: process.env.GA_MEASUREMENT_ID || 'G-QZXZEYDCM3',
    gsc_verification_code:
      process.env.GSC_VERIFICATION_CODE || 'EJFxlagt7XP9E0DbvBeJtDR5T-KKZmH9sT3pdAImmoQ',
    gsc_html_file_token: process.env.GSC_HTML_FILE_TOKEN || '',
    razorpay_mode: 'test',
    support_email: 'support@createbio.store',
  };

  const upsertSetting = db.prepare(`
    INSERT OR IGNORE INTO website_settings (setting_key, setting_value) VALUES (?, ?)
  `);
  for (const [k, v] of Object.entries(defaultSettings)) {
    upsertSetting.run(k, v);
  }

  // Upgrade previously seeded empty GA / GSC settings to connected defaults
  const existingGaRow = db
    .prepare("SELECT setting_value FROM website_settings WHERE setting_key = 'ga_measurement_id'")
    .get() as { setting_value: string } | undefined;
  if (existingGaRow && existingGaRow.setting_value.trim() === '') {
    db.prepare(
      "UPDATE website_settings SET setting_value = ?, updated_at = datetime('now') WHERE setting_key = 'ga_measurement_id'"
    ).run(defaultSettings.ga_measurement_id);
    db.prepare(
      "UPDATE website_settings SET setting_value = '1', updated_at = datetime('now') WHERE setting_key = 'ga_enabled'"
    ).run();
  }

  const existingGscRow = db
    .prepare("SELECT setting_value FROM website_settings WHERE setting_key = 'gsc_verification_code'")
    .get() as { setting_value: string } | undefined;
  if (existingGscRow && existingGscRow.setting_value.trim() === '') {
    db.prepare(
      "UPDATE website_settings SET setting_value = ?, updated_at = datetime('now') WHERE setting_key = 'gsc_verification_code'"
    ).run(defaultSettings.gsc_verification_code);
  }

  db.prepare(
    `UPDATE website_settings SET setting_value = ?, updated_at = datetime('now')
     WHERE setting_key = 'hero_subheadline' AND setting_value LIKE '%A4 marriage biodatas%'`
  ).run(defaultSettings.hero_subheadline);

  // Seed FAQs
  const faqCount = db.prepare('SELECT COUNT(*) as c FROM faqs').get() as { c: number };
  if (faqCount.c === 0) {
    const insertFaq = db.prepare(
      'INSERT INTO faqs (question, answer, category, sort_order) VALUES (?, ?, ?, ?)'
    );
    const seedFaqs = [
      [
        'Do I need an account to explore templates or try the biodata builder?',
        'No. You can explore all 20 templates, build your biodata in the live editor, and preview your A4 layout without signing up. Creating a free account lets you save profiles to your private dashboard and return anytime.',
        'Getting Started',
        1,
      ],
      [
        'Does the AI Biodata Writer invent or exaggerate personal details?',
        'Never. Our server-side Gemini AI assistant strictly uses only the facts you enter in the form. It polishes grammar, tone, and phrasing—and always shows you a draft you can edit or regenerate before applying.',
        'AI Assistant',
        2,
      ],
      [
        'Are Bengali and Hindi scripts supported in the A4 PDF download?',
        'Yes. CreateBio loads dedicated Noto Sans Bengali and Noto Sans Devanagari fonts so Bengali and Hindi biodatas render cleanly without broken ligatures in both live preview and PDF export.',
        'Languages & PDF',
        3,
      ],
      [
        'Is my family and contact information kept private?',
        'Yes. Your biodatas are private to your authenticated account, never exposed on public URLs, and only sent to the AI assistant when you explicitly opt in. You can delete any profile or your entire account permanently at any time.',
        'Privacy & Security',
        4,
      ],
      [
        'How does Razorpay billing work for Premium plans?',
        'Payments are verified server-side using Razorpay HMAC-SHA256 signature validation. While merchant credentials are being finalized, checkout operates in Test Mode so no real funds are charged.',
        'Billing & Plans',
        5,
      ],
      [
        'Can I deploy CreateBio on Hostinger shared hosting?',
        'Yes. The repository includes a complete Hostinger deployment package with the PHP 8.2+ REST API, MySQL schema, Apache .htaccess rules, and step-by-step setup documentation.',
        'Hosting',
        6,
      ],
    ];
    for (const [q, a, c, o] of seedFaqs) {
      insertFaq.run(q, a, c, o);
    }
  }

  // Seed AdSense placements (disabled by default until publisher ID & approval exist)
  const adCount = db.prepare('SELECT COUNT(*) as c FROM ad_placements').get() as { c: number };
  if (adCount.c === 0) {
    const insertAd = db.prepare(
      'INSERT INTO ad_placements (slot_key, slot_name, ad_client, ad_slot_id, is_enabled) VALUES (?, ?, ?, ?, ?)'
    );
    insertAd.run('templates_banner', 'Template Gallery Bottom Banner', '', '', 0);
    insertAd.run('faq_sidebar', 'FAQ Page Footer Banner', '', '', 0);
    insertAd.run('builder_below', 'Builder Below Workspace Banner', '', '', 0);
  }
}

export function getSettingsMap(): Record<string, string> {
  const rows = db.prepare('SELECT setting_key, setting_value FROM website_settings').all() as Array<{
    setting_key: string;
    setting_value: string;
  }>;
  const map: Record<string, string> = {};
  for (const row of rows) {
    map[row.setting_key] = row.setting_value;
  }
  return map;
}

export default db;
