# Hostinger Permanent Data Storage & Automated Daily Backup Guide — CreateBio (`createbio.store`)

CreateBio supports **both** Hostinger hosting runtimes cleanly while storing all users, biodatas, admins, payments, settings, uploads, and encrypted backups permanently outside Git deployment folders and `public_html`.

- **Mode 1: Hostinger Node.js Web App** (`server.js` with `mysql2` connecting directly to Hostinger MySQL/MariaDB)
- **Mode 2: Hostinger Shared Hosting (PHP 8.2+ & MySQL 8.0+)** (`hostinger-deploy/backend/api/index.php` + `dist/`)

---

## 1. Hostinger MySQL/MariaDB Setup (Permanent Primary Database)

1. In **Hostinger hPanel -> Databases -> Management**, create a MySQL database (e.g. `u123456789_createbio`) and a dedicated database user with least-privilege permissions (`SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX, ALTER` — never grant `DROP` or `SUPER` to the runtime web user).
2. Open **phpMyAdmin** and import `hostinger-deploy/database/schema.sql`.
   - Every table uses `CREATE TABLE IF NOT EXISTS` and `INSERT IGNORE` (non-destructive; never drops or resets existing tables).
3. If upgrading an older Hostinger MySQL database, import both safe additive migrations:
   - `hostinger-deploy/database/migrations/001_safe_additive_upgrade.sql`
   - `hostinger-deploy/database/migrations/002_deployment_logs_and_protection.sql`

---

## 2. Directory Isolation (Separating Git Deployments from Uploads, External `.env` & Backups)

Keep your Git deployment folder strictly for application code. Store uploads, persistent `.env`, SQLite fallback (if ever used), and backups outside both `public_html` and the Git repository so GitHub auto-sync **never** touches user data:

```text
/home/<cpanel-user>/
├── createbio-app/                <-- GitHub deployment directory (CODE ONLY)
├── createbio-backend/            <-- Protected PHP API & config (if using PHP mode)
│   ├── config.php
│   ├── api/index.php
│   └── scripts/hostinger-backup-cron.php
├── createbio-storage/            <-- OUTSIDE public_html & Git (NEVER touched by deploys)
│   ├── .env                      <-- Persistent server env vars loaded automatically on boot
│   ├── database/createbio.db     <-- Fallback SQLite path (only if MySQL not yet set)
│   ├── uploads/users/<id>/...    <-- Protected user portraits & documents
│   └── backups/                  <-- Encrypted daily archives (.tar.gz.enc / .zip.enc)
│       ├── .backup.key
│       ├── backup.log
│       └── createbio-backup-full-....enc
└── public_html/                  <-- Static frontend assets (PHP mode only)
```

---

## 3. Environment Configuration (Why GitHub Sync Lost Data Before & How It Is Fixed)

> **Why data previously disappeared on Hostinger:** Whenever `MYSQL_HOST`, `MYSQL_DATABASE`, `MYSQL_USER`, and `MYSQL_PASSWORD` were missing from Hostinger Node.js Environment Variables (and no external `/home/<user>/createbio-storage/.env` existed), the backend fell back to creating a local SQLite file inside the Git deployment folder—which Hostinger overwrites/cleans on every GitHub deployment!
>
> **Permanent Fix:** Add your Hostinger MySQL credentials in **hPanel -> Node.js -> Environment Variables** AND/OR save them once in `/home/<cpanel-user>/createbio-storage/.env` (`chmod 600`), which the server (`src/server/env.ts`) and all CLI scripts automatically load on every boot.

### A. Node.js Runtime (`hPanel -> Node.js -> Environment Variables` or `~/createbio-storage/.env`)
```env
NODE_ENV=production
APP_URL=https://createbio.store
SESSION_SECRET=<random-64-char-hex>
GEMINI_API_KEY=<your-server-side-gemini-key>

# Hostinger MySQL Primary Database (Permanent across all GitHub syncs)
DB_ENGINE=mysql
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_DATABASE=u123456789_createbio
MYSQL_USER=u123456789_cbadmin
MYSQL_PASSWORD=<strong-password>

# Protected Storage Outside Git Deployment Dir
CREATEBIO_STORAGE_ROOT=/home/<cpanel-user>/createbio-storage
UPLOADS_DIR=/home/<cpanel-user>/createbio-storage/uploads
BACKUP_DIR=/home/<cpanel-user>/createbio-storage/backups
BACKUP_RETENTION_DAYS=30
BACKUP_CRON_HOUR_UTC=2
BACKUP_ENCRYPTION_KEY=<64-char-hex-from-openssl-rand-hex-32>

# Optional Off-Site Encrypted Copy (Cloudflare R2 / S3 / Backblaze B2) & Alerts
BACKUP_REMOTE_S3_ENDPOINT=
BACKUP_REMOTE_S3_BUCKET=
BACKUP_REMOTE_S3_REGION=auto
BACKUP_REMOTE_S3_ACCESS_KEY=
BACKUP_REMOTE_S3_SECRET_KEY=
ALERT_WEBHOOK_URL=
ALERT_EMAIL=support@createbio.store
```

### B. Verify Protection & Post-Deploy Health
```bash
# 1. Confirm no destructive SQL & check storage isolation
node scripts/pre-deploy-check.mjs

# 2. Verify live endpoints & persistent DB connection after deploy
node scripts/post-deploy-verify.mjs --url https://createbio.store
```

### C. PHP Shared Hosting (`createbio-backend/config.php`)
Copy `hostinger-deploy/backend/config.php.example` to `/home/<cpanel-user>/createbio-backend/config.php` (`chmod 600`) and populate `db_*`, `uploads_dir`, `backup_dir`, and `backup_encryption_key`.

---

## 4. Safe Migration from SQLite to Hostinger MySQL (Explicit Approval Required)

Never auto-overwrite live MySQL records. Inspect and migrate safely in two explicit steps:

1. **Dry-run inspection (zero writes):**
   ```bash
   node scripts/migrate-sqlite-to-mysql.mjs
   ```
2. **Execute additive migration (creates pre-migration backup first, uses `INSERT IGNORE`):**
   ```bash
   node scripts/migrate-sqlite-to-mysql.mjs --confirm-migrate
   ```

---

## 5. Automated Daily Backups via Hostinger Cron Jobs

Set up a daily cron job in **hPanel -> Advanced -> Cron Jobs** (runs every day at 02:00 UTC):

- **Option A — Node.js Runtime Cron:**
  ```bash
  0 2 * * * /usr/bin/node /home/<user>/createbio-app/scripts/run-backup.mjs >> /home/<user>/createbio-storage/backups/cron.log 2>&1
  ```
- **Option B — Shared Hosting PHP Cron:**
  ```bash
  0 2 * * * /usr/bin/php /home/<user>/createbio-backend/scripts/hostinger-backup-cron.php >> /home/<user>/createbio-storage/backups/cron.log 2>&1
  ```
- **Option C — Shell `mysqldump` + OpenSSL Cron:**
  ```bash
  0 2 * * * MYSQL_DATABASE=... MYSQL_USER=... MYSQL_PASSWORD=... BACKUP_ENCRYPTION_KEY=... /bin/bash /home/<user>/createbio-backend/scripts/hostinger-backup.sh
  ```

Each run:
1. Exports all MySQL tables (`INSERT IGNORE` SQL + JSON snapshot).
2. Copies all files in `uploads/`.
3. Encrypts the compressed archive using **AES-256-GCM** before saving.
4. Verifies the SHA-256 checksum and test-decrypts the archive immediately.
5. Pushes an optional encrypted copy to off-site S3/R2/B2 storage or webhook.
6. Prunes local backup files older than 30 days.
7. Sends webhook/email failure alerts and surfaces any unacknowledged failure banner inside `/admin -> Backups & Storage`.

---

## 6. Documented Restore Procedure

### Step 1: Verify & Decrypt Backup Archive
```bash
# Check integrity & list contents without extracting
BACKUP_ENCRYPTION_KEY="<your-key>" node scripts/restore-backup.mjs /path/to/createbio-backup-full-....tar.gz.enc --verify-only

# Extract database dumps + uploads safely into a staging directory
BACKUP_ENCRYPTION_KEY="<your-key>" node scripts/restore-backup.mjs /path/to/createbio-backup-full-....tar.gz.enc --extract-dir /tmp/createbio-restore
```

### Step 2: Restore Database (Non-Destructive)
- Open phpMyAdmin or run via SSH:
  ```bash
  mysql -u <db_user> -p <db_name> < /tmp/createbio-restore/database/dump.sql
  ```
- Because `dump.sql` uses `INSERT IGNORE`, missing/deleted records are restored cleanly without dropping newer rows. (For a full point-in-time replacement, import into a fresh staging database first, verify row counts, then swap.)

### Step 3: Restore User Uploads
```bash
rsync -av /tmp/createbio-restore/uploads/ /home/<user>/createbio-storage/uploads/
chmod -R 750 /home/<user>/createbio-storage/uploads
```
Clean up `/tmp/createbio-restore` once verified.
