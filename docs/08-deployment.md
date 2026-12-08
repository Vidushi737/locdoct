# 08 — Deployment, Environments & Operations

## 1. Environments

| Environment | Purpose | Characteristics |
|---|---|---|
| `development` | Local engineering via Docker Compose | Hot-reload optional, Mailpit for SMTP capture, local private storage volume, OpenAPI docs enabled. |
| `staging` | Pre-production verification | Mirrors prod containers, TLS reverse proxy, managed/containerized Postgres + Redis, restricted OpenAPI. |
| `production` | Live patient & doctor traffic | Non-root containers, TLS (Caddy/Nginx), secrets injected from secret manager, OpenAPI docs disabled, automated backups. |

---

## 2. Container Topology (`docker-compose.yml`)

| Service | Image / Build | Port | Healthcheck |
|---|---|---|---|
| `db` | `postgis/postgis:16-3.4-alpine` | `5432` | `pg_isready -U $POSTGRES_USER -d $POSTGRES_DB` |
| `redis` | `redis:7-alpine` | `6379` | `redis-cli ping` |
| `backend` | `backend/Dockerfile` (non-root) | `8000` | `GET http://127.0.0.1:8000/health/ready` |
| `worker` | `backend/Dockerfile` (non-root, ARQ entrypoint) | — | Python heartbeat / Redis ping check |
| `frontend` | `frontend/Dockerfile` (Nginx non-root) | `3000 -> 8080` | `GET http://127.0.0.1:8080/healthz` |

Both `backend` and `worker` use `depends_on` with `condition: service_healthy` for `db` and `redis`.

---

## 3. Startup & Migration Commands

```bash
# 1. Configure environment
cp .env.example .env

# 2. Build and start stack
docker compose up --build -d

# 3. Verify health
docker compose ps
curl -s http://localhost:8000/health/live
curl -s http://localhost:8000/health/ready

# 4. Run database migrations
docker compose exec backend alembic upgrade head

# 5. Confirm PostGIS extension
docker compose exec db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT postgis_version();"
```

---

## 4. Backup & Restore Strategy (Expanded & Tested in Phase 10)

- **Database:** Automated daily logical dumps (`pg_dump --format=custom`) + continuous WAL archiving for point-in-time recovery (PITR).
- **Private file storage:** Synced/replicated private volume or versioned S3 bucket with server-side encryption (SSE).
- **Restore verification:** Phase 10 includes a repeatable restore runbook that restores a dump into a scratch PostgreSQL+PostGIS instance, runs `alembic current`, and verifies row counts.

---

## 5. Graceful Shutdown & Timeouts

- FastAPI lifespan disposes the async SQLAlchemy engine (`await engine.dispose()`) and closes the Redis connection pool on SIGTERM/SIGINT.
- Database connections enforce `DB_POOL_TIMEOUT_SECONDS` and PostgreSQL `statement_timeout` (`DB_STATEMENT_TIMEOUT_MS`) to prevent hung workers under load.
