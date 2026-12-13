#!/usr/bin/env bash
set -euo pipefail

ROOT="${CAMPUS_ROOT:-/srv/campus2.0}"
ENV_FILE="${ENV_FILE:-$ROOT/.env}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
STAMP="$(date +%Y%m%d%H%M%S)"

# shellcheck disable=SC1090
source "$ENV_FILE"

UPLOADS_PATH="${UPLOAD_DIR:-$ROOT/shared/uploads}"
if [[ "$UPLOADS_PATH" != /* ]]; then
  UPLOADS_PATH="$ROOT/server/$UPLOADS_PATH"
fi

mkdir -p "$BACKUP_DIR"

MYSQL_PWD="$DB_PASSWORD" mysqldump \
  -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" \
  --single-transaction --routines --triggers --no-tablespaces \
  "$DB_NAME" | gzip > "$BACKUP_DIR/mysql-$STAMP.sql.gz"

tar -czf "$BACKUP_DIR/uploads-$STAMP.tar.gz" \
  -C "$(dirname "$UPLOADS_PATH")" "$(basename "$UPLOADS_PATH")"

echo "backup: $BACKUP_DIR/mysql-$STAMP.sql.gz"
echo "backup: $BACKUP_DIR/uploads-$STAMP.tar.gz"
