#!/usr/bin/env bash
# Daily PostgreSQL + uploads backup for the production stack.
# Add to cron (as the deploy user):
#   0 2 * * * /opt/locdoct/app/deploy/backup.sh >> /var/log/locdoct-backup.log 2>&1
#
# Backups live in BACKUP_DIR and are kept for 14 days. Copy them off the VM
# (Oracle Object Storage / Cloudflare R2) before relying on them in production.

set -euo pipefail

cd "$(dirname "$0")/.."
BACKUP_DIR="${BACKUP_DIR:-/opt/locdoct/backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

mkdir -p "$BACKUP_DIR"

COMPOSE=(docker compose --env-file .env.production -f docker-compose.prod.yml)

echo "==> Dumping PostgreSQL"
"${COMPOSE[@]}" exec -T db \
  sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' \
  > "$BACKUP_DIR/locdoct-db-$STAMP.dump"

echo "==> Archiving private uploads"
docker run --rm \
  -v locdoct-prod_private_storage:/data:ro \
  -v "$BACKUP_DIR":/backup \
  alpine:3.20 sh -c "tar czf /backup/locdoct-uploads-$STAMP.tar.gz -C /data ."

echo "==> Pruning backups older than 14 days"
find "$BACKUP_DIR" -type f -name 'locdoct-*' -mtime +14 -delete

echo "Backup complete: $BACKUP_DIR/locdoct-*-$STAMP.*"
