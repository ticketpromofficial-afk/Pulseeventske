#!/usr/bin/env bash
# ==============================================================================
# Pulse Events KE - Free/OSS PostgreSQL / Supabase Backup Script
# Usage:
#   SUPABASE_DB_URL="postgresql://postgres:PASS@db.REF.supabase.co:5432/postgres" ./scripts/backup-db.sh
# Cron example (daily at 02:30 EAT):
#   30 2 * * * /bin/bash /opt/ticket-promo/scripts/backup-db.sh >> /var/log/pulse-backup.log 2>&1
# ==============================================================================
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/pulse-events}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/pulse_events_${TIMESTAMP}.sql.gz"

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "ERROR: SUPABASE_DB_URL is not set." >&2
  exit 1
fi

if ! command -v pg_dump >/dev/null 2>&1; then
  echo "ERROR: pg_dump not installed. Install postgresql-client." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Starting PostgreSQL backup -> ${OUT_FILE}"
pg_dump "${SUPABASE_DB_URL}" \
  --no-owner \
  --no-privileges \
  --format=plain \
  | gzip -9 > "${OUT_FILE}"

chmod 600 "${OUT_FILE}"

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Pruning backups older than ${RETENTION_DAYS} days"
find "${BACKUP_DIR}" -type f -name "pulse_events_*.sql.gz" -mtime +"${RETENTION_DAYS}" -delete

ls -lh "${OUT_FILE}"
echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Backup complete."
