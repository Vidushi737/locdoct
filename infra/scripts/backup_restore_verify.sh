#!/usr/bin/env bash
set -euo pipefail

# Repeatable PostgreSQL + PostGIS backup & restore verification drill for LOCDOCT.
# Supports either:
#   DATABASE_URL="postgresql://..." ./infra/scripts/backup_restore_verify.sh
# or local Docker Compose container fallback (locdoct-db-1 / docker compose exec -T db).

SCRATCH_DB="locdoct_restore_verify_$$"
DUMP_FILE="$(mktemp "${TMPDIR:-/tmp}/locdoct-backup-XXXXXX.dump")"

cleanup() {
  rm -f "${DUMP_FILE}"
  if [ -n "${DATABASE_URL:-}" ]; then
    psql "${ADMIN_URL}" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"${SCRATCH_DB}\";" >/dev/null 2>&1 || true
  else
    docker compose exec -T db sh -c "psql -U \"\$POSTGRES_USER\" -d postgres -v ON_ERROR_STOP=1 -c 'DROP DATABASE IF EXISTS \"${SCRATCH_DB}\";'" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

echo "1. Creating custom-format pg_dump backup..."
if [ -n "${DATABASE_URL:-}" ]; then
  ADMIN_URL="${DATABASE_URL%/*}/postgres"
  pg_dump "${DATABASE_URL}" --format=custom --no-owner --no-acl --file="${DUMP_FILE}"

  echo "2. Creating scratch database ${SCRATCH_DB} and restoring..."
  psql "${ADMIN_URL}" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"${SCRATCH_DB}\";"
  psql "${ADMIN_URL}" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${SCRATCH_DB}\";"
  SCRATCH_URL="${DATABASE_URL%/*}/${SCRATCH_DB}"
  psql "${SCRATCH_URL}" -v ON_ERROR_STOP=1 -c "CREATE EXTENSION IF NOT EXISTS postgis; CREATE EXTENSION IF NOT EXISTS pg_trgm;"
  pg_restore --no-owner --no-acl --dbname="${SCRATCH_URL}" "${DUMP_FILE}"

  echo "3. Verifying schema version and core table integrity..."
  psql "${SCRATCH_URL}" -v ON_ERROR_STOP=1 -c "
    SELECT version_num AS alembic_revision FROM alembic_version;
    SELECT 'users' AS table_name, COUNT(*) FROM users
    UNION ALL SELECT 'appointments', COUNT(*) FROM appointments
    UNION ALL SELECT 'prescriptions', COUNT(*) FROM prescriptions
    UNION ALL SELECT 'medical_records', COUNT(*) FROM medical_records
    UNION ALL SELECT 'medicines', COUNT(*) FROM medicines
    UNION ALL SELECT 'pharmacies', COUNT(*) FROM pharmacies
    UNION ALL SELECT 'notifications', COUNT(*) FROM notifications;
  "
else
  docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl' > "${DUMP_FILE}"

  echo "2. Creating scratch database ${SCRATCH_DB} in local Docker db and restoring..."
  docker compose exec -T db sh -c "psql -U \"\$POSTGRES_USER\" -d postgres -v ON_ERROR_STOP=1 -c 'DROP DATABASE IF EXISTS \"${SCRATCH_DB}\";'"
  docker compose exec -T db sh -c "psql -U \"\$POSTGRES_USER\" -d postgres -v ON_ERROR_STOP=1 -c 'CREATE DATABASE \"${SCRATCH_DB}\";'"
  docker compose exec -T db sh -c "pg_restore -U \"\$POSTGRES_USER\" -d \"${SCRATCH_DB}\" --no-owner --no-acl" < "${DUMP_FILE}"

  echo "3. Verifying schema version and core table integrity..."
  docker compose exec -T db sh -c "psql -U \"\$POSTGRES_USER\" -d \"${SCRATCH_DB}\" -v ON_ERROR_STOP=1" <<'SQL'
    SELECT version_num AS alembic_revision FROM alembic_version;
    SELECT 'users' AS table_name, COUNT(*) FROM users
    UNION ALL SELECT 'appointments', COUNT(*) FROM appointments
    UNION ALL SELECT 'prescriptions', COUNT(*) FROM prescriptions
    UNION ALL SELECT 'medical_records', COUNT(*) FROM medical_records
    UNION ALL SELECT 'medicines', COUNT(*) FROM medicines
    UNION ALL SELECT 'pharmacies', COUNT(*) FROM pharmacies
    UNION ALL SELECT 'notifications', COUNT(*) FROM notifications;
SQL
fi

echo "Backup and scratch restore verification PASSED."
