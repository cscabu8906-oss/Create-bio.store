# Hostinger Shared Hosting Deployment Guide — CreateBio (createbio.store)

CreateBio builds into a static React + Vite bundle (`dist/`) that runs **without Node.js** on Hostinger shared hosting, paired with a protected **PHP 8.2+ REST API** and **MySQL 8.0+ database**.

## 1. Build the Production Frontend Locally
```bash
npm install
npm run build
```
This outputs static HTML, JS, CSS, and font/image assets inside `dist/`.

## 2. Directory Layout on Hostinger
Upload files via Hostinger File Manager or SFTP using this structure:
```text
/home/<your-cpanel-user>/
├── createbio-backend/              <-- Protected outside public_html
│   ├── config.php                  <-- Copied from config.php.example with real secrets
│   └── api/
│       └── index.php               <-- From hostinger-deploy/backend/api/index.php
└── public_html/
    ├── .htaccess                   <-- From hostinger-deploy/public_html/.htaccess
    ├── api-gateway.php             <-- One-line bridge: <?php require '/home/<user>/createbio-backend/api/index.php';
    ├── index.html                  <-- All contents of dist/
    ├── assets/                     <-- All contents of dist/assets/
    └── src/assets/images/          <-- Copied automatically by vite build
```

## 3. MySQL Database Setup (hPanel)
1. Open **hPanel -> Databases -> Management** and create a new MySQL database and user.
2. Open **phpMyAdmin**, select the new database, and import `hostinger-deploy/database/schema.sql`.
3. Update `createbio-backend/config.php` with `db_host`, `db_name`, `db_user`, `db_pass`.

## 4. Environment & Secret Configuration
In `createbio-backend/config.php`:
- `gemini_api_key`: Your server-side Google Gemini API key (never placed in Vite/React `.env`).
- `razorpay_key_id` & `razorpay_key_secret`: Use `rzp_test_...` keys while testing; switch to live keys only after webhook and KYC verification.
- `app_url`: `https://createbio.store`

## 5. First-Time Admin Setup
CreateBio ships with **no default admin password**. Once deployed:
1. Visit `https://createbio.store/admin/login`.
2. When no administrator exists in `admin_users`, the **First-Time Administrator Setup** form appears automatically.
3. Register your super-admin email and a 10+ character password. Bootstrap locks permanently afterward.

## 6. Hostinger Node.js GitHub Deployment (Alternative to Shared PHP)
If deploying the repository directly via **Hostinger Node.js Web Apps (GitHub)**:
- **Entry file**: `server.js` (pre-built and also generated automatically by `npm run build` / `postinstall`)
- **Start command**: `npm start` (`node server.js`)
- **Required Environment Variables** in Hostinger hPanel:
  - `GEMINI_API_KEY`: Your Google Gemini API key
  - `NODE_ENV`: `production`
  - `APP_URL`: `https://createbio.store`
  - `SESSION_SECRET`: Random 32+ character string for signed CSRF/session security
- Do **not** upload `hostinger-deploy/public_html/.htaccess` when running the Node.js server, because `.htaccess` rewrites `/api/*` to `api-gateway.php`.
- If a reverse proxy or WAF (ModSecurity / Cloudflare) returns an HTML `403 Forbidden` page on `POST /api/*`, whitelist `/api/*` JSON requests in hPanel WAF/ModSecurity rules.

## 7. Compatibility Notes
- **PDF Export**: Runs client-side using vector `@media print` A4 rules and `html-to-image` + `jsPDF`, requiring zero headless Chromium binaries on Hostinger shared hosting.
- **Bengali & Hindi Rendering**: Uses Google Fonts (`Noto Sans Bengali` & `Noto Sans Devanagari`) directly in DOM and print output so Indic ligatures never break.
- **Email Password Reset**: On shared hosting without external SMTP, configure `PHPMailer` with Hostinger SMTP (`smtp.hostinger.com:465`) inside `auth/forgot-password`.
