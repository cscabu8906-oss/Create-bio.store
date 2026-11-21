#!/usr/bin/env bash
# ==============================================================================
# CreateBio (createbio.store) — Hostinger Shell/Cron Automated Daily Backup Script
# Usage:
#   chmod +x hostinger-backup.sh
#   BACKUP_ENCRYPTION_KEY="<strong-passphrase>" ./hostinger-backup.sh
# Recommended Hostinger Cron Job (Daily at 02:00 UTC):
#   0 2 * * * /bin/bash /home/<user>/createbio-backend/scripts/hostinger-backup.sh >> /home/<user>/createbio-storage/backups/cron.log 2>&1
# ==============================================================================
set -euo pipefail

APP_ROOT="${APP_ROOT:-$HOME/createbio-backend}"
STORAGE_ROOT="${STORAGE_ROOT:-$HOME/createbio-storage}"
UPLOADS_DIR="${UPLOADS_DIR:-$STORAGE_ROOT/uploads}"
BACKUP_DIR="${BACKUP_DIR:-$STORAGE_ROOT/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"

MYSQL_HOST="${MYSQL_HOST:-127.0.0.1}"
MYSQL_PORT="${MYSQL_PORT:-3306}"
MYSQL_DATABASE="${MYSQL_DATABASE:-}"
MYSQL_USER="${MYSQL_USER:-}"
MYSQL_PASSWORD="${MYSQL_PASSWORD:-}"

BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-}"
ALERT_WEBHOOK_URL="${ALERT_WEBHOOK_URL:-}"
ALERT_EMAIL="${ALERT_EMAIL:-}"
REMOTE_S3_BUCKET="${REMOTE_S3_BUCKET:-}"

mkdir -p "$BACKUP_DIR" "$UPLOADS_DIR"
chmod 750 "$BACKUP_DIR"

TIMESTAMP="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
WORK_DIR="$(mktemp -d)"
ARCHIVE_NAME="createbio-shell-backup-${TIMESTAMP}.tar.gz.enc"
ARCHIVE_PATH="${BACKUP_DIR}/${ARCHIVE_NAME}"
LOG_FILE="${BACKUP_DIR}/backup.log"

cleanup() {
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

notify_failure() {
  local reason="$1"
  echo "[$(date -u +%FT%TZ)] FAILED: ${reason}" | tee -a "$LOG_FILE" >&2
  if [[ -n "$ALERT_WEBHOOK_URL" ]]; then
    curl -fsS -X POST "$ALERT_WEBHOOK_URL" \
      -H "Content-Type: application/json" \
      -d "{\"service\":\"createbio.store\",\"severity\":\"critical\",\"event\":\"shell_backup_failed\",\"message\":\"${reason}\"}" \
      || true
  fi
  if [[ -n "$ALERT_EMAIL" ]] && command -v mail >/dev/null 2>&1; then
    printf "CreateBio automated backup failed at %s\nReason: %s\n" "$(date -u +%FT%TZ)" "$reason" \
      | mail -s "[CreateBio] Backup Failure Alert" "$ALERT_EMAIL" || true
  fi
  exit 1
}

if [[ -z "$BACKUP_ENCRYPTION_KEY" ]]; then
  KEY_FILE="${BACKUP_DIR}/.backup.key"
  if [[ -f "$KEY_FILE" ]]; then
    BACKUP_ENCRYPTION_KEY="$(cat "$KEY_FILE")"
  else
    BACKUP_ENCRYPTION_KEY="$(openssl rand -hex 32)"
    printf "%s" "$BACKUP_ENCRYPTION_KEY" > "$KEY_FILE"
    chmod 600 "$KEY_FILE"
  fi
fi

# 1. Dump Hostinger MySQL/MariaDB safely (non-locking single-transaction snapshot)
mkdir -p "${WORK_DIR}/database" "${WORK_DIR}/uploads" "${WORK_DIR}/config"
if [[ -n "$MYSQL_DATABASE" && -n "$MYSQL_USER" ]]; then
  MYSQL_PWD="$MYSQL_PASSWORD" mysqldump \
    --host="$MYSQL_HOST" \
    --port="$MYSQL_PORT" \
    --user="$MYSQL_USER" \
    --single-transaction \
    --quick \
    --routines \
    --triggers \
    --default-character-set=utf8mb4 \
    "$MYSQL_DATABASE" > "${WORK_DIR}/database/mysql-dump.sql" \
    || notify_failure "mysqldump failed for database ${MYSQL_DATABASE}"
else
  echo "SKIP: MYSQL_DATABASE/MYSQL_USER not set in shell env." > "${WORK_DIR}/database/README.txt"
fi

# 2. Copy User Uploads (Preserving structure outside public_html & Git repo)
if [[ -d "$UPLOADS_DIR" ]]; then
  cp -a "${UPLOADS_DIR}/." "${WORK_DIR}/uploads/" 2>/dev/null || true
fi

# 3. Copy Server Config Manifest (if present outside Git)
if [[ -f "${APP_ROOT}/config.php" ]]; then
  cp -p "${APP_ROOT}/config.php" "${WORK_DIR}/config/config.php.bak"
fi

# 4. Compress & Encrypt with AES-256-CBC + PBKDF2
RAW_TAR="${WORK_DIR}/payload.tar.gz"
tar -czf "$RAW_TAR" -C "$WORK_DIR" database uploads config \
  || notify_failure "tar compression failed"

openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 \
  -in "$RAW_TAR" \
  -out "$ARCHIVE_PATH" \
  -pass env:BACKUP_ENCRYPTION_KEY \
  || notify_failure "OpenSSL encryption failed"

chmod 600 "$ARCHIVE_PATH"

# 5. Verify Backup Integrity (SHA-256 + Test Decrypt + gzip test)
sha256sum "$ARCHIVE_PATH" > "${ARCHIVE_PATH}.sha256"
chmod 600 "${ARCHIVE_PATH}.sha256"
sha256sum -c "${ARCHIVE_PATH}.sha256" >/dev/null \
  || notify_failure "SHA-256 checksum verification failed"

openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 \
  -in "$ARCHIVE_PATH" \
  -pass env:BACKUP_ENCRYPTION_KEY | gzip -t \
  || notify_failure "Encrypted archive decryption integrity test failed"

# 6. Optional Off-Site Encrypted Sync (AWS S3 / Cloudflare R2 / Backblaze B2 CLI)
if [[ -n "$REMOTE_S3_BUCKET" ]] && command -v aws >/dev/null 2>&1; then
  aws s3 cp "$ARCHIVE_PATH" "s3://${REMOTE_S3_BUCKET}/createbio-backups/${ARCHIVE_NAME}" --only-show-errors \
    || notify_failure "External S3 off-site sync failed"
fi

# 7. Enforce 30-Day Retention Policy
find "$BACKUP_DIR" -maxdepth 1 -type f -name "createbio-shell-backup-*" -mtime "+${RETENTION_DAYS}" -delete || true

SIZE_BYTES="$(wc -c < "$ARCHIVE_PATH" | tr -d ' ')"
SHA_HASH="$(awk '{print $1}' "${ARCHIVE_PATH}.sha256")"
echo "[$(date -u +%FT%TZ)] SUCCESS file=${ARCHIVE_NAME} size=${SIZE_BYTES} sha256=${SHA_HASH}" | tee -a "$LOG_FILE"
