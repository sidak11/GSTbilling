#!/usr/bin/env bash
# ==============================================================================
# GST Billing & Inventory Management System - Database Backup Script
# Creates a timestamped SQL dump (tables, data, triggers, views, routines).
#
# Usage (local MySQL / XAMPP):
#   ./scripts/backup.sh
#   DB_USER=root DB_PASSWORD=secret BACKUP_DIR=./backups ./scripts/backup.sh
#
# Usage (Docker Compose mysql container):
#   DOCKER_SERVICE=mysql DB_PASSWORD=gst_root_password ./scripts/backup.sh
#
# Restore Steps:
#   1. Ensure the target database exists (or create it):
#      mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS gst_billing CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
#   2. Restore from a backup file:
#      Local MySQL:   mysql -u root -p gst_billing < backups/gst_billing_YYYY-MM-DD_HH-MM-SS.sql
#      Docker:        docker compose exec -T mysql mysql -u root -pgst_root_password gst_billing < backups/gst_billing_YYYY-MM-DD_HH-MM-SS.sql
# ==============================================================================
set -euo pipefail

TIMESTAMP="$(date +%Y-%m-%d_%H-%M-%S)"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-3306}"
DB_USER="${DB_USER:-root}"
DB_PASSWORD="${DB_PASSWORD:-}"
DB_NAME="${DB_NAME:-gst_billing}"
DOCKER_SERVICE="${DOCKER_SERVICE:-}"

mkdir -p "$BACKUP_DIR"
OUT_FILE="${BACKUP_DIR}/${DB_NAME}_${TIMESTAMP}.sql"

DUMP_FLAGS=(
  --single-transaction
  --routines
  --triggers
  --events
  --hex-blob
  --default-character-set=utf8mb4
)

if [ -n "$DOCKER_SERVICE" ]; then
  echo "Backing up Docker service '$DOCKER_SERVICE' database '$DB_NAME' -> $OUT_FILE"
  if [ -n "$DB_PASSWORD" ]; then
    docker compose exec -T -e MYSQL_PWD="$DB_PASSWORD" "$DOCKER_SERVICE" \
      mysqldump -u"$DB_USER" "${DUMP_FLAGS[@]}" "$DB_NAME" > "$OUT_FILE"
  else
    docker compose exec -T "$DOCKER_SERVICE" \
      mysqldump -u"$DB_USER" "${DUMP_FLAGS[@]}" "$DB_NAME" > "$OUT_FILE"
  fi
else
  echo "Backing up MySQL database '$DB_NAME' on ${DB_HOST}:${DB_PORT} -> $OUT_FILE"
  MYSQL_PWD="$DB_PASSWORD" mysqldump \
    -h "$DB_HOST" \
    -P "$DB_PORT" \
    -u "$DB_USER" \
    "${DUMP_FLAGS[@]}" \
    "$DB_NAME" > "$OUT_FILE"
fi

echo "Backup created successfully: $OUT_FILE"
