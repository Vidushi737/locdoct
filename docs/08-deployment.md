# 08 — Deployment, Environments & Operations

## 1. Environments

| Environment | Purpose | Characteristics |
|---|---|---|
| `development` | Local engineering via Docker Compose | Hot-reload optional, Mailpit for SMTP capture, local private storage volume, OpenAPI docs enabled. |
| `staging` | Pre-production verification | Mirrors production containers; use a separate Neon branch/project and a separate Render service. |
| `production` | Live patient & doctor traffic | Vercel frontend, Render free Docker web service, Render free Key Value, Neon free PostgreSQL/PostGIS, Neon Object Storage. OpenAPI docs disabled. |

---

## 2. Production Topology

| Component | Provider | Plan | Notes |
|---|---|---|---|
| Frontend | Vercel | Hobby (free) | Static SPA. `frontend/vercel.json` proxies `/api` and `/health` to Render. |
| API | Render | Free web service | Docker image from `backend/Dockerfile`; runs `backend/start.sh`; sleeps after 15 minutes of inactivity. |
| Rate limiting / cache | Render | Free Key Value | 25 MB, Redis-compatible, internal-only URL, data lost on restart. |
| Database | Neon | Free | PostgreSQL + PostGIS. 1 GB storage, scale-to-zero after 5 minutes, no 30-day expiry. |
| Private uploads | Neon Object Storage | Free | S3-compatible bucket, 5 GB per project. Doctor photos and verification documents survive Render restarts. |

Request flow:

```text
Browser → https://locdoct.vercel.app
        → Vercel rewrite /api/*, /health/*
        → https://locdoct-api.onrender.com
        → Neon Postgres (public TLS, direct endpoint)
        → Neon Object Storage (S3 API, path-style)
        → Render Key Value (private network)
```

The browser never calls Render or Neon directly, so refresh cookies remain first-party and no CORS changes are needed.

---

## 3. Startup & Migration Commands

### Local development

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

### Production (Render)

`backend/start.sh` runs on every container start:

```sh
alembic upgrade head
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
```

The free plan runs one container, so migrations cannot race. Never edit a migration that has already run; add a new revision. Migrations are idempotent and run again on cold starts/restarts.

---

## 4. Backup & Restore Strategy

- **Database:** Neon Free includes 6 hours of instant restore (up to 1 GB of changes) and one manual snapshot. Before risky migrations, create a manual snapshot in the Neon Console. For off-platform backups, run `pg_dump` against the **direct** connection string (not the `-pooler` host):
  ```bash
  pg_dump "postgresql://USER:PASSWORD@ep-...neon.tech/neondb?sslmode=require" \
    --format=custom --file="locdoct-$(date +%F).dump"
  ```
- **Private files:** Neon Object Storage objects are durable and branch with the project. There are no scheduled object backups on the free plan, so periodically copy the bucket somewhere independent (for example `aws s3 sync` to Cloudflare R2) or take a Neon branch/snapshot before large changes. Phase 10 formalizes off-site retention.
- **Redis:** Free Render Key Value is in-memory and holds only rate-limit counters and cache entries. Nothing there needs backup.
- **Restore verification:** Run `./infra/scripts/backup_restore_verify.sh` (with `DATABASE_URL` for Neon/Postgres or using local Docker Compose) to execute a repeatable backup dump, restore into a scratch database with PostGIS + `pg_trgm`, verify `alembic_version`, and check core table row counts cleanly before dropping the scratch database.

---

## 5. Graceful Shutdown & Timeouts

- FastAPI lifespan disposes the async SQLAlchemy engine and closes the Redis connection pool on SIGTERM/SIGINT.
- `DB_POOL_TIMEOUT_SECONDS` and PostgreSQL `statement_timeout` (`DB_STATEMENT_TIMEOUT_MS`) prevent hung requests.
- Render sends SIGTERM and allows 30 seconds for shutdown (`maxShutdownDelaySeconds`).
- Neon closes idle computes after 5 minutes; the next query wakes the database in roughly a second. Connections use `pool_pre_ping`, so stale connections are replaced.

---

## 6. Free Deployment — Vercel + Render + Neon

This is the current production setup. It costs $0/month within the providers' free allowances. It is not "always on": Render sleeps idle services and Neon suspends idle computes.

### 6.1 Free-tier limits and honest caveats

| Resource | Free allowance | Important limitation |
|---|---|---|
| Render web service | 0.1 CPU / 512 MB, 750 instance hours/month | Sleeps after 15 minutes idle; ~1 minute cold start; ephemeral disk; no shell, scaling, or one-off jobs. |
| Render Key Value | 25 MB, 50 connections | In-memory only; data lost on restart; one free instance per workspace. |
| Neon Postgres | 1 GB storage, 100 CU-hours/project/month, 5 GB egress | Scale-to-zero after 5 minutes; 6-hour restore window; no expiry, but compute stops until next month if CU-hours run out. |
| Neon Object Storage | 5 GB/project | Shares the project's 5 GB/month egress; no CDN; bucket branch-scoped. |
| Vercel Hobby | Static hosting + rewrites | Non-commercial use only. |
| Leaflet + OpenStreetMap + Photon | Interactive maps & geocoding | `$0` recurring API cost. Public Photon endpoints have community fair-use rate limits; never use public Nominatim for autocomplete; swap via `PHOTON_BASE_URL` / `VITE_MAP_TILE_URL` to self-host at scale. |

- Data in Neon Postgres and Neon Object Storage persists across Render restarts. The Render filesystem does not; that is why uploads use S3.
- The first request after Render sleeps can take 30–90 seconds. Through the Vercel proxy it may return a gateway timeout before Render wakes; retry or hit the Render URL directly once.
- Render free workers are not available. Phase 9 background jobs (email reminders, cleanup) need a paid Render worker, an external scheduler, or a cron-triggered endpoint. The API itself does not need the worker.
- Render blocks outbound SMTP ports 25/465/587 on free services. Use an HTTPS email API (for example Resend or Brevo) for Phase 9.
- Free tiers can change. Re-check limits before relying on this for a real clinic.

### 6.2 Prerequisites

- GitHub repository containing this project on the default branch (`render.yaml` must be visible to Render).
- [Render](https://dashboard.render.com/register) account.
- [Neon](https://console.neon.tech/signup) account.
- Vercel project already deployed (the frontend is live at `https://locdoct.vercel.app`).

### 6.3 Create the Neon database

1. In the Neon Console, create a project:
   - **Name:** `locdoct`
   - **Region:** **AWS Asia Pacific (Singapore)** — matches Render's `singapore` region.
   - **Postgres version:** the current default (16 or newer).
2. Open **Connect** and turn **Connection pooling off**. Copy the **direct** connection string:
   ```text
   postgresql://USER:PASSWORD@ep-...ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   ```
   Do **not** use the host containing `-pooler`: migrations and the app's session `statement_timeout` need a direct session. One free Render instance does not need PgBouncer.
3. Keep the string for Render. The backend automatically converts `postgresql://` to `postgresql+asyncpg://`, maps `sslmode=require` to asyncpg's `ssl=require`, and removes `channel_binding` (which asyncpg does not support).
4. Optional but recommended: open the Neon **SQL Editor** and confirm the required extensions are available before deploying:
   ```sql
   CREATE EXTENSION IF NOT EXISTS postgis;
   CREATE EXTENSION IF NOT EXISTS btree_gist;
   CREATE EXTENSION IF NOT EXISTS pgcrypto;
   CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
   CREATE EXTENSION IF NOT EXISTS citext;
   CREATE EXTENSION IF NOT EXISTS pg_trgm;
   ```
   Migration `0001_enable_extensions` runs the same statements. PostGIS is supported on Neon.

### 6.4 Create the Neon Object Storage bucket

1. In the Neon Console, open your project and branch, then the **Object storage** tab.
2. Click **New bucket**:
   - **Name:** `locdoct-private`
   - **Access level:** **Private**
3. Open **Connect → Storage** (or **Settings → Credentials**) and create a credential with both `storage:read` and `storage:write`. Copy the values immediately; the secret is shown once.
4. Map them to Render:

   | Neon value | Render variable |
   |---|---|
   | Bucket name | `S3_BUCKET` (`locdoct-private`) |
   | `AWS_ENDPOINT_URL_S3` | `S3_ENDPOINT_URL` |
   | `AWS_ACCESS_KEY_ID` | `S3_ACCESS_KEY_ID` |
   | `AWS_SECRET_ACCESS_KEY` | `S3_SECRET_ACCESS_KEY` |
   | `AWS_REGION` (Singapore: `ap-southeast-1`) | `S3_REGION` |

The backend uses path-style S3 addressing, which Neon requires, and only stores private objects. Downloads still go through the authenticated API.

### 6.5 Deploy the Render Blueprint

1. Push the repo to GitHub. `render.yaml` at the repo root defines:
   - `locdoct-api`: free Docker web service in Singapore.
   - `locdoct-redis`: free Key Value instance, internal-only.
2. In the Render Dashboard, click **New → Blueprint**, connect the repository, and apply.
3. Render prompts for the values marked `sync: false`:
   - `DATABASE_URL` — the Neon **direct** connection string.
   - `S3_BUCKET` — `locdoct-private`.
   - `S3_ENDPOINT_URL` — the Neon storage endpoint.
   - `S3_ACCESS_KEY_ID` — Neon token ID.
   - `S3_SECRET_ACCESS_KEY` — Neon secret access key.
   `JWT_SECRET_KEY` is generated automatically. `REDIS_URL` is wired from the free Key Value instance.
4. Apply the Blueprint. The first build creates the Docker image and runs `sh start.sh`, which applies migrations and starts Uvicorn.
5. Watch the service logs. A successful deploy passes the `/health/ready` check.
6. Verify:
   ```bash
   curl -s https://locdoct-api.onrender.com/health/live
   curl -s https://locdoct-api.onrender.com/health/ready
   ```
   `/health/live` returns 200 immediately. `/health/ready` should return:
   ```json
   {"status":"ok","app":"LOCDOCT","checks":{"db":"ok","redis":"ok"},"request_id":"..."}
   ```
   The first request after a sleep may take up to a minute. If readiness returns 503, check the Render logs for the failing dependency.

**If you prefer not to use the Blueprint:** create a Web Service from the repo, choose **Docker**, Dockerfile path `backend/Dockerfile`, context `backend`, plan **Free**, region **Singapore**, health check `/health/ready`, Docker command `sh start.sh`. Create a free Key Value instance separately and copy its **internal** URL into `REDIS_URL`. Add the same environment variables listed in `render.yaml`.

### 6.6 Point Vercel at Render

`frontend/vercel.json` already proxies to `https://locdoct-api.onrender.com`. If your Render service has a different name, update both rewrite destinations, commit, and push:

```bash
git add frontend/vercel.json
git commit -m "Point frontend API proxy at Render"
git push
```

Vercel redeploys automatically. Verify the full path:

```bash
curl -s https://locdoct.vercel.app/health/ready
```

Then open the site and test register → login → doctor search → appointment → doctor photo/document upload. The browser only talks to Vercel, so cookies remain first-party.

### 6.7 Deploying future phases

```bash
git add -A
git commit -m "Phase 6: consultations"
git push
```

Render redeploys automatically on `main` (`autoDeployTrigger: commit`). `backend/start.sh` applies new migrations before serving traffic. There is a short restart window on the single free instance. Never rewrite a migration that has already run in production.

To use a different branch or disable auto-deploy, change `autoDeployTrigger` in `render.yaml` or use the Render Dashboard.

### 6.8 Backups and maintenance

- Before a risky migration, create a manual snapshot in Neon (**Branches → Create snapshot**). Free includes one manual snapshot; delete an old one first if needed.
- Use Neon's 6-hour instant restore for accidental writes.
- Run `pg_dump` periodically and store it off Neon (laptop, encrypted cloud drive, or R2). See section 4.
- Review Render's **Billing → Included usage** monthly; free instance hours and bandwidth are finite.
- Monitor `https://locdoct-api.onrender.com/health/ready` with a free uptime service. Note that pinging it keeps Render awake and consumes free instance hours; a 10-minute interval stays under 750 hours for a 31-day month, but Neon still scales to zero. Use alerts, not aggressive polling.
- Rotate `JWT_SECRET_KEY`, Neon database passwords, and S3 credentials if they are ever exposed. Rotating the JWT key logs everyone out. Rotating Neon storage credentials does not affect existing objects.

### 6.9 Costs

| Item | Cost |
|---|---|
| Render free web service | $0 |
| Render free Key Value | $0 |
| Neon free Postgres | $0 |
| Neon Object Storage (5 GB) | $0 |
| Vercel Hobby | $0 |
| **Total** | **$0/month** |

Vercel Hobby is non-commercial. A real clinic product needs Vercel Pro (or self-hosting), Render paid compute/worker, and Neon Launch; Phase 10 hardening is also required before handling real patient data.

### 6.10 Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Render deploy fails health check | DB or Redis unreachable | Open Render logs; confirm `DATABASE_URL` is the **direct** Neon string and `REDIS_URL` is the internal Key Value URL. |
| `TypeError: connect() got an unexpected keyword argument 'sslmode'` | Old backend build without URL normalization | Deploy the latest commit; `backend/app/core/config.py` maps `sslmode` to `ssl`. |
| Neon `password authentication failed` | Password copied incorrectly or contains URL-unsafe characters | Copy the connection string again; percent-encode special characters or reset the role password. |
| `CREATE EXTENSION postgis` fails | Extension not permitted or wrong database | Run the extension SQL from section 6.3 in the Neon SQL Editor; confirm you are on the project's main branch. |
| Uploads return 500 | S3 settings missing/wrong | Check `S3_BUCKET`, endpoint, region, key/secret, and that the credential has `storage:write`; bucket must be private. |
| Uploaded file download returns 404 | Credential is scoped to a different Neon branch | Create the credential on the same branch as the bucket, or on an ancestor branch. |
| Vercel returns 502/504 for `/api` or `/health` | Render asleep, suspended, or service name changed | Open the Render URL directly; check Render status and the rewrite host in `frontend/vercel.json`. |
| Login works but refresh loses the session | Calling Render directly instead of Vercel, or wrong cookie flags | Use `https://locdoct.vercel.app`; keep `COOKIE_SECURE=true` and `COOKIE_SAMESITE=lax`. |
| First request takes ~1 minute | Render free cold start + Neon wake | Expected on the free plan; retry. Paid instances remove both. |
| Render says free instance hours exhausted | 750 hours used across free web services | Wait for the monthly reset or upgrade the service. |
| Neon says compute suspended | 100 CU-hours used for the project this month | Wait for the monthly reset or upgrade to Neon Launch. Data is not deleted. |
| Background emails never send | No free worker; SMTP ports blocked | Add a paid Render worker or external scheduler; use an HTTPS email API for delivery. |

### 6.11 Upgrade path

When the project outgrows free:

- **Render Starter** web service removes sleeping and gives 0.5 CPU / 512 MB; a **Starter worker** runs ARQ jobs. Add a persistent disk only if you move uploads back to local storage.
- **Neon Launch** adds always-on compute, more storage/egress, 7-day restore history, and no hard 1 GB cap. It is usage-priced with no monthly minimum.
- **Vercel Pro** is required for commercial use.
- **Self-hosted Photon & OSM Tiles:** Deploy Photon (OSM extract + OpenSearch Docker container) and/or an OpenStreetMap tile server and set `PHOTON_BASE_URL`, `VITE_PHOTON_URL`, and `VITE_MAP_TILE_URL` in Render/Vercel environment settings. No code changes or paid API keys are needed.

The application code does not change for these upgrades; only the Render plan, Neon plan, and environment variables change.
