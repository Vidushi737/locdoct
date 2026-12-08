#!/usr/bin/env bash
# Pull, build, migrate, and restart the production stack.
# Run from anywhere inside the cloned repo (usually /opt/locdoct/app).

set -euo pipefail

cd "$(dirname "$0")/.."

if [[ ! -f .env.production ]]; then
  echo "Missing .env.production. Copy .env.production.example and fill it in first." >&2
  exit 1
fi

COMPOSE=(docker compose --env-file .env.production -f docker-compose.prod.yml)

if [[ -d .git ]]; then
  echo "==> Pulling latest code"
  git pull --ff-only
fi

echo "==> Building images"
"${COMPOSE[@]}" build

echo "==> Running database migrations"
"${COMPOSE[@]}" up -d db redis
"${COMPOSE[@]}" run --rm migrate

echo "==> Starting services"
"${COMPOSE[@]}" up -d --remove-orphans

echo "==> Removing dangling images"
docker image prune -f >/dev/null

echo "==> Status"
"${COMPOSE[@]}" ps
