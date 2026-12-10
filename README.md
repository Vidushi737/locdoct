# LOCDOCT

**LOCDOCT** is a digital practice platform for independent local doctors and their patients, with the integrated **MedFind** medicine discovery module.

## Core Principles

- **Two roles only:** `PATIENT` and `DOCTOR` (no hospital entities, no pharmacy accounts, no admin dashboard).
- **PostgreSQL + PostGIS** as the single source of truth for durable relational and geospatial data.
- **Honest states:** No fake confirmations, no synthetic stock presented as live, no automated medical diagnosis or substitution.
- **Backend-enforced authorization:** All access control and state transitions are enforced server-side.

## Architecture Overview

- **Backend:** FastAPI (Python 3.12+), SQLAlchemy 2.0 (async), Alembic, PostgreSQL 16 + PostGIS (Haversine + spatial GiST), Redis, ARQ worker, Photon geocoding client (cached + throttled).
- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Leaflet + OpenStreetMap tiles, Photon address autocomplete, React Router, TanStack Query, Axios, React Hook Form, Zod.
- **Infrastructure:** Docker Compose (`db`, `redis`, `backend`, `worker`, `frontend`).

## Quick Start

1. Copy environment variables and fill in non-empty secrets/credentials:
   ```bash
   cp .env.example .env
   ```
2. Start all services:
   ```bash
   make up
   ```
3. Run database migrations:
   ```bash
   make migrate
   ```
4. Check health endpoints:
   ```bash
   curl -s http://localhost:8000/health/live
   curl -s http://localhost:8000/health/ready
   ```
5. Optional CLI utilities (development only):
   ```bash
   docker compose exec backend python -m app.cli seed-dev-data
   docker compose exec backend python -m app.cli import-medfind-inventory /path/to/inventory.csv
   ```
6. Open the frontend at `http://localhost:5173` (or `http://localhost:3000` in Docker Compose).

## Verification & Backup Drill

- **Full test & lint checks:** `make lint && make test` (and `cd backend && mypy app`, `cd frontend && npm run build`).
- **Database backup & restore drill:** `./infra/scripts/backup_restore_verify.sh` creates a custom `pg_dump`, restores it into an ephemeral scratch database, checks `alembic_version` and table counts, and cleans up automatically.

## Deployment

The production topology is:

- **Frontend:** Vercel (`frontend/` is the project root). `frontend/vercel.json` proxies `/api` and `/health` to Render.
- **API + rate limiting:** Render free Docker web service + free Key Value, defined in `render.yaml`.
- **Database + private uploads:** Neon free PostgreSQL/PostGIS and Neon Object Storage (S3-compatible).

The full zero-cost runbook is in [docs/08-deployment.md](docs/08-deployment.md#6-free-deployment--vercel--render--neon). In short:

1. Create a Neon project in Singapore, copy the **direct** connection string, and create a private object-storage bucket plus a `storage:read`/`storage:write` credential.
2. In Render, create a **Blueprint** from this repo. Enter the Neon database URL and the five `S3_*` values when prompted.
3. Render builds `backend/Dockerfile`, runs migrations via `backend/start.sh`, and serves `https://locdoct-api.onrender.com`.
4. Push a change to `main`; Render redeploys automatically.

The free plan sleeps after 15 minutes idle, so the first request may take up to a minute. The database and uploaded files persist on Neon.

## Zero-Cost Location Stack

LOCDOCT uses 100% open-source, zero-cost location services with no paid mapping/places APIs:

- **Maps & Attribution:** Leaflet (`leaflet`) rendering configurable OpenStreetMap tiles (`VITE_MAP_TILE_URL`).
- **Autocomplete & Reverse Geocoding:** Photon (`PHOTON_BASE_URL`, defaulting to `https://photon.komoot.io`) proxied, cached, and throttled server-side via `/api/v1/location/search` and `/api/v1/location/reverse-geocode` (never hitting public Nominatim for autocomplete).
- **Distance Search:** PostgreSQL + PostGIS spatial index + exact Haversine distance (`haversine_km`) across `2`, `5`, `10`, `25`, and `50 km` filters.
- **Scale & Self-Hosting:** Both Photon (Docker OpenSearch + OSM extract) and OSM tile servers can be self-hosted later by setting `PHOTON_BASE_URL`, `VITE_PHOTON_URL`, and `VITE_MAP_TILE_URL` without changing application code.

## Documentation

See [`docs/`](./docs/) for full Phase 1 design documentation:
- [`01-architecture.md`](./docs/01-architecture.md)
- [`02-er-diagram.md`](./docs/02-er-diagram.md)
- [`03-database-schema.md`](./docs/03-database-schema.md)
- [`04-api-spec.md`](./docs/04-api-spec.md)
- [`05-frontend-routes.md`](./docs/05-frontend-routes.md)
- [`06-workflows.md`](./docs/06-workflows.md)
- [`07-security.md`](./docs/07-security.md)
- [`08-deployment.md`](./docs/08-deployment.md)
- [`09-roadmap.md`](./docs/09-roadmap.md)
