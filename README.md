# LOCDOCT

**LOCDOCT** is a digital practice platform for independent local doctors and their patients, with the integrated **MedFind** medicine discovery module.

## Core Principles

- **Two roles only:** `PATIENT` and `DOCTOR` (no hospital entities, no pharmacy accounts, no admin dashboard).
- **PostgreSQL + PostGIS** as the single source of truth for durable relational and geospatial data.
- **Honest states:** No fake confirmations, no synthetic stock presented as live, no automated medical diagnosis or substitution.
- **Backend-enforced authorization:** All access control and state transitions are enforced server-side.

## Architecture Overview

- **Backend:** FastAPI (Python 3.12+), SQLAlchemy 2.0 (async), Alembic, PostgreSQL 16 + PostGIS, Redis, ARQ worker.
- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Axios, React Hook Form, Zod.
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
5. Open the frontend at `http://localhost:5173` (or `http://localhost:3000` in Docker Compose).

## Deployment

The production topology is:

- **Frontend:** Vercel (`frontend/` is the project root). `frontend/vercel.json` proxies `/api` and `/health` to the backend.
- **Backend, worker, PostgreSQL/PostGIS, Redis, TLS:** one Oracle Cloud **Always Free** ARM VM running `docker-compose.prod.yml` behind Caddy.

The full zero-cost runbook is in [docs/08-deployment.md](docs/08-deployment.md#6-free-always-on-deployment--vercel--oracle-cloud-always-free). In short:

```bash
# On the VM, from /opt/locdoct/app
cp .env.production.example .env.production   # fill in secrets + DuckDNS domain
chmod 600 .env.production
./deploy/update.sh
```

Ongoing deploys after a `git push`:

```bash
ssh ubuntu@<vm-ip>
cd /opt/locdoct/app && ./deploy/update.sh
```

Daily database + upload backups: `./deploy/backup.sh` (see section 6.9 of the deployment guide).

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
