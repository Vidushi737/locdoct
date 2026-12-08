#!/bin/sh
# Production start command for Render (and other container hosts).
# Applies pending migrations before serving traffic. Free Render instances run
# exactly one container, so there is no migration race.
set -eu

alembic upgrade head
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
