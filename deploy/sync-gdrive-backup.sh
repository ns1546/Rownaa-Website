#!/usr/bin/env bash
# ==============================================================================
# Rownaa Encrypted Backup Sync to Google Drive (rclone, drive.file scope)
# Automatically copies AES-256 encrypted database backups (*.bak.enc + manifests)
# from BACKUP_DIR (/var/backups/rownaa) to Google Drive folder: Rownaa-Backups
# Zero manual clicks required — run hourly by cron.
# ==============================================================================
set -euo pipefail

ENV_FILE="${ROWNAA_ENV_FILE:-/var/www/rownaa/.env}"
ENV_BACKUP_DIR=""
if [[ -r "${ENV_FILE}" ]]; then
  ENV_BACKUP_DIR="$(grep -E '^BACKUP_DIR=' "${ENV_FILE}" | tail -n 1 | cut -d'=' -f2- | tr -d '\r"' | xargs || true)"
fi

SRC_DIR="${ROWNAA_BACKUP_DIR:-${ENV_BACKUP_DIR:-/var/backups/rownaa}}"
REMOTE="${ROWNAA_GDRIVE_REMOTE:-gdrive:Rownaa-Backups}"
RCLONE_BIN="$(command -v rclone || echo /usr/bin/rclone)"
LOCK_FILE="/var/lock/rownaa-gdrive-sync.lock"

if command -v flock >/dev/null 2>&1; then
  exec 9>"${LOCK_FILE}"
  if ! flock -n 9; then
    echo "[$(date -u +%FT%TZ)] Another Google Drive backup sync is already running; skipping."
    exit 0
  fi
fi

if [[ ! -d "${SRC_DIR}" ]]; then
  echo "[$(date -u +%FT%TZ)] Backup folder missing: ${SRC_DIR}"
  exit 1
fi

if [[ ! -x "${RCLONE_BIN}" ]]; then
  echo "[$(date -u +%FT%TZ)] rclone binary not found"
  exit 1
fi

echo "[$(date -u +%FT%TZ)] Syncing encrypted snapshots from ${SRC_DIR} -> ${REMOTE}"
"${RCLONE_BIN}" copy "${SRC_DIR}" "${REMOTE}" \
  --include "*.bak.enc" \
  --include "*.manifest.json" \
  --min-age 15s \
  --stats-one-line \
  -v
echo "[$(date -u +%FT%TZ)] Google Drive backup sync completed."
