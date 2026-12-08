# 08 — Deployment, Environments & Operations

## 1. Environments

| Environment | Purpose | Characteristics |
|---|---|---|
| `development` | Local engineering via Docker Compose | Hot-reload optional, Mailpit for SMTP capture, local private storage volume, OpenAPI docs enabled. |
| `staging` | Pre-production verification | Mirrors prod containers, TLS reverse proxy, managed/containerized Postgres + Redis, restricted OpenAPI. |
| `production` | Live patient & doctor traffic | Vercel frontend + Oracle Cloud Always Free VM (Ubuntu, Docker, Caddy TLS), self-hosted Postgres/PostGIS + Redis, non-root containers, OpenAPI docs disabled, automated backups. |

---

## 2. Container Topology

### Development (`docker-compose.yml`)

| Service | Image / Build | Port | Healthcheck |
|---|---|---|---|
| `db` | `postgis/postgis:16-3.4-alpine` | `5432` | `pg_isready -U $POSTGRES_USER -d $POSTGRES_DB` |
| `redis` | `redis:7-alpine` | `6379` | `redis-cli ping` |
| `backend` | `backend/Dockerfile` (non-root) | `8000` | `GET http://127.0.0.1:8000/health/ready` |
| `worker` | `backend/Dockerfile` (non-root, ARQ entrypoint) | — | Python heartbeat / Redis ping check |
| `frontend` | `frontend/Dockerfile` (Nginx non-root) | `3000 -> 8080` | `GET http://127.0.0.1:8080/healthz` |

### Production (`docker-compose.prod.yml`)

| Service | Image / Build | Public? | Notes |
|---|---|---|---|
| `db` | `imresamu/postgis:16-3.4-alpine` | No | Multi-arch (ARM64 + amd64); PostGIS 16-3.4. |
| `redis` | `redis:7-alpine` | No | AOF persistence, `noeviction` for the ARQ queue. |
| `migrate` | `backend/Dockerfile` | No | One-shot `alembic upgrade head`; blocks backend/worker until it exits 0. |
| `backend` | `backend/Dockerfile` (non-root) | No | Reached only by Caddy on the Docker network. |
| `worker` | `backend/Dockerfile` (non-root) | No | `python -m app.workers.main`. |
| `caddy` | `caddy:2-alpine` | **80/443** | Automatic Let's Encrypt TLS, reverse proxy for `/api/*` and `/health/*`. |
| frontend | Vercel | Yes | Static SPA; rewrites `/api` and `/health` to the VM. |

Both `backend` and `worker` wait for `db` and `redis` to be healthy and for `migrate` to complete successfully.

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

### Production

See [section 6](#6-free-always-on-deployment--vercel--oracle-cloud-always-free). The short version:

```bash
cd /opt/locdoct/app
./deploy/update.sh
```

---

## 4. Backup & Restore Strategy

- **Database:** `deploy/backup.sh` runs `pg_dump --format=custom` daily and keeps 14 days locally. Copy dumps off the VM (Oracle Object Storage gives 20 GB free; Cloudflare R2 gives 10 GB free) before relying on them. Phase 10 formalizes off-site retention and a tested restore drill.
- **Private file storage:** `deploy/backup.sh` archives the `private_storage` Docker volume. The VM's block volume also gets free Oracle volume backups (five total, boot + block combined).
- **Restore verification:** Phase 10 includes a repeatable runbook that restores a dump into a scratch PostgreSQL+PostGIS instance, runs `alembic current`, and verifies row counts.

---

## 5. Graceful Shutdown & Timeouts

- FastAPI lifespan disposes the async SQLAlchemy engine (`await engine.dispose()`) and closes the Redis connection pool on SIGTERM/SIGINT.
- Database connections enforce `DB_POOL_TIMEOUT_SECONDS` and PostgreSQL `statement_timeout` (`DB_STATEMENT_TIMEOUT_MS`) to prevent hung workers under load.
- Compose gives the API a 30-second stop grace period.

---

## 6. Free, Always-On Deployment — Vercel + Oracle Cloud Always Free

This is the recommended zero-cost topology: the frontend stays on Vercel, and the entire backend (API, worker, PostgreSQL + PostGIS, Redis, TLS) runs on one Oracle Cloud Always Free ARM VM. There are no trial credits, no 30-day database expiry, no cold starts, and uploads persist on the VM's disk.

### 6.1 Why this topology

| Option | Cost | Always on? | Database lifetime | Background worker | Upload persistence |
|---|---|---|---|---|---|
| **Oracle Cloud Always Free (this guide)** | **$0** | **Yes** | **Life of account** | **Yes** | **Yes (disk + backups)** |
| Render free + Neon free | $0 | No (API sleeps after 15 min) | No expiry on Neon | No (Render workers are paid-only) | Needs S3/R2 |
| Render paid | ~$20/mo | Yes | Permanent | Yes | Yes |

**Honest caveats:**

- Oracle requires a credit/debit card for identity verification. Always Free resources are not charged; a temporary small authorization hold may appear.
- A1 capacity can be temporarily unavailable in a region (“out of host capacity”). Retry or try another availability domain.
- Oracle may reclaim Always Free VMs that are idle for 7 days (CPU 95th percentile <20% **and** network <20% **and**, for A1, memory <20%). Allocating 4 GB and running this stack (~1.5–2 GB used) keeps memory above 20%; keep an uptime monitor on the API as well.
- You are the system administrator: OS patches, backups, TLS renewal (Caddy automates TLS), and monitoring are your responsibility until Phase 10 hardens operations.
- Always Free is fine for development and early production. It is not a substitute for the security/compliance work in Phase 10.

### 6.2 Prerequisites

- Oracle Cloud account (free sign-up).
- A free [DuckDNS](https://www.duckdns.org) subdomain, or an `sslip.io` hostname (no signup).
- SSH key pair for the VM.
- The repo pushed to GitHub (private is fine; the VM needs a deploy key or token to clone it).

### 6.3 Create the Oracle VM

1. Sign in to Oracle Cloud. Choose the **home region closest to your users** (for India: Mumbai or Hyderabad; Singapore is also close). Always Free resources must live in the home region, and the home region cannot be changed later.
2. Go to **Compute → Instances → Create instance**.
3. Configure:
   - **Image:** Canonical Ubuntu 24.04 (or 22.04), Always Free-eligible.
   - **Shape:** `VM.Standard.A1.Flex` — **2 OCPUs, 4 GB RAM** (within the current Always Free allowance of 2 OCPU / 12 GB total).
   - **Boot volume:** 50 GB (within the 200 GB Always Free block storage).
   - **Networking:** create/choose a VCN with a public subnet and assign a public IPv4 address.
   - **SSH keys:** upload your public key.
4. Create the instance and note its **public IPv4 address**.
5. If you see “out of host capacity,” try the other availability domain or retry later. Do not upgrade to a paid shape.

### 6.4 Open ports in Oracle

In **Networking → Virtual Cloud Networks → your VCN → Security Lists → Default Security List**, add ingress rules:

| Source | Protocol | Destination port | Purpose |
|---|---|---|---|
| `0.0.0.0/0` | TCP | `80` | Let's Encrypt HTTP challenge / HTTP→HTTPS redirect |
| `0.0.0.0/0` | TCP | `443` | HTTPS API |
| your IP only | TCP | `22` | SSH (restrict this) |

Do **not** open 5432, 6379, or 8000. Those services are only on the Docker network.

The Ubuntu image also has an iptables firewall. `deploy/oracle-setup.sh` opens 80/443 there; the Oracle security list above is still required.

### 6.5 Point a free hostname at the VM

**DuckDNS (recommended):**

1. Sign in at [duckdns.org](https://www.duckdns.org).
2. Create a subdomain, e.g. `locdoct-api`, and set its IP to the VM's public IPv4.
3. Verify from your laptop:
   ```bash
   dig +short locdoct-api.duckdns.org
   ```
   It must return the VM's IP before Caddy starts.

**No-signup alternative — sslip.io:** if the public IP is `140.238.1.2`, use `140-238-1-2.sslip.io` (replace dots with dashes). Then set `DOMAIN` accordingly.

If the VM's public IP ever changes, update DuckDNS (or change `DOMAIN` + `frontend/vercel.json`) and run `./deploy/update.sh`.

### 6.6 Bootstrap the VM

```bash
# On your laptop: connect to the VM
ssh ubuntu@<VM_PUBLIC_IP>

# On the VM: install git, prepare the app directory, clone the repo
sudo apt-get update && sudo apt-get install -y git
sudo mkdir -p /opt/locdoct
sudo chown "$USER":"$USER" /opt/locdoct
git clone <your-repo-url> /opt/locdoct/app
cd /opt/locdoct/app

# Install Docker, swap, firewall rules, unattended upgrades
./deploy/oracle-setup.sh

# Log out and back in so the docker group membership applies
exit
ssh ubuntu@<VM_PUBLIC_IP>
docker run --rm hello-world

# Configure production secrets
cd /opt/locdoct/app
cp .env.production.example .env.production
chmod 600 .env.production
openssl rand -hex 24   # copy into POSTGRES_PASSWORD and DATABASE_URL
openssl rand -hex 32   # copy into JWT_SECRET_KEY
nano .env.production
```

In `.env.production`, set at minimum:

- `POSTGRES_PASSWORD` **and** the identical password inside `DATABASE_URL` (use the hex value; it is URL-safe).
- `JWT_SECRET_KEY`.
- `DOMAIN` (e.g. `locdoct-api.duckdns.org`).
- `ACME_EMAIL` (a real address for Let's Encrypt expiry notices).
- `CORS_ORIGINS` (keep `["https://locdoct.vercel.app"]`, or add your custom frontend domain).

Then build and start everything:

```bash
./deploy/update.sh
```

The first build takes a few minutes on the ARM VM. Watch the logs:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml logs -f caddy backend
```

Verify HTTPS directly against the VM:

```bash
curl -s https://locdoct-api.duckdns.org/health/live
curl -s https://locdoct-api.duckdns.org/health/ready
```

Both should return JSON with `"status": "ok"`. If Caddy cannot obtain a certificate, DNS is not pointing at the VM yet or ports 80/443 are still closed.

### 6.7 Point Vercel at the VM

`frontend/vercel.json` in this repo points at `https://locdoct-api.duckdns.org`. If you chose a different DuckDNS/sslip.io hostname, update both rewrite destinations, then:

```bash
git add frontend/vercel.json
git commit -m "Point frontend API proxy at Oracle backend"
git push
```

Vercel redeploys automatically. Verify the full path:

```bash
curl -s https://locdoct.vercel.app/health/ready
```

Then open the site and test register → login → doctor search → appointment. The browser only talks to Vercel, so cookies remain first-party and no CORS changes are needed.

### 6.8 Deploying future phases

```bash
# Locally: implement and test a phase
git add -A && git commit -m "Phase 6: consultations"
git push

# On the VM
cd /opt/locdoct/app
./deploy/update.sh
```

`update.sh` pulls, builds, runs `alembic upgrade head` via the one-shot `migrate` service, then restarts backend/worker. There is a few seconds of API downtime while containers are recreated — acceptable for this single-VM setup. Never edit a migration that has already run in production; add a new revision.

Optional later: automate this with a GitHub Actions self-hosted runner or a deploy webhook. That is Phase 10 work.

### 6.9 Backups and maintenance

```bash
# Manual backup (database + uploads)
cd /opt/locdoct/app
./deploy/backup.sh

# Daily at 02:00 UTC
crontab -e
# add:
0 2 * * * /opt/locdoct/app/deploy/backup.sh >> /var/log/locdoct-backup.log 2>&1
```

- Backups go to `/opt/locdoct/backups` and are pruned after 14 days.
- Copy backups off the VM regularly. Oracle Object Storage includes 20 GB free; Cloudflare R2 includes 10 GB free.
- Oracle block volumes include five free backups (boot + block combined). Take a weekly boot-volume backup from the console until Phase 10 implements off-site backups.
- Ubuntu unattended security upgrades are enabled by `oracle-setup.sh`. Reboot when the kernel requires it (`sudo reboot`), then confirm the stack restarts (`docker compose ... ps`).
- Monitor `https://locdoct-api.duckdns.org/health/ready` with a free uptime service (UptimeRobot, Better Stack) and set an alert email.

### 6.10 Costs

| Item | Cost |
|---|---|
| Oracle Cloud Always Free VM (2 OCPU / 12 GB allowance) | $0 |
| 200 GB block storage, 10 TB/month egress | $0 |
| DuckDNS subdomain | $0 |
| Vercel Hobby frontend | $0 |
| **Total** | **$0/month** |

Vercel Hobby is for non-commercial projects. If this becomes a commercial clinic product, budget for Vercel Pro (or self-host the frontend on the VM) and Phase 10 hardening.

### 6.11 Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Caddy cannot get a certificate | DNS not pointing at the VM, or ports 80/443 closed | `dig +short <domain>`; check the Oracle security list and `sudo iptables -L INPUT -n` |
| Vercel shows `502` / `DNS_HOSTNAME_NOT_FOUND` | `frontend/vercel.json` points at the wrong host | Update both rewrites, push, wait for Vercel |
| `docker: permission denied` | Docker group not applied | Log out/in, or `newgrp docker` |
| “out of host capacity” | A1 capacity unavailable in that AD | Retry, try the other AD, or wait |
| Build fails on ARM | An image lacks ARM64 support | Keep using `imresamu/postgis` and the official multi-arch images; `docker buildx imagetools inspect <image>` to verify |
| Health check returns 503 | DB or Redis not reachable | `docker compose ... logs db redis backend`; check `DATABASE_URL` and `REDIS_URL` |
| Login succeeds but refresh loses the session | Using the direct VM URL instead of Vercel, or wrong cookie settings | Use `https://locdoct.vercel.app`; keep `COOKIE_SECURE=true`, `COOKIE_SAMESITE=lax` |
| Uploads fail with 500 | Disk full or permissions | `df -h`, `docker system df`; the volume is writable by UID 10001 |
| Worker keeps restarting | Redis unreachable or ARQ misconfigured | `docker compose ... logs worker`; check `REDIS_URL` |
| Disk filling up | Old images/build cache/backups | `docker image prune -af`, trim `/opt/locdoct/backups` |
| Can't send email (Phase 9) | Oracle blocks outbound port 25 | Use an email API or SMTP on port 587 (Resend, Brevo, SES, etc.) |

### 6.12 If Oracle is not an option

- **Render free + Neon free + Cloudflare R2:** $0, but the API sleeps after 15 minutes, there is no background worker on Render's free plan, and uploads require implementing S3 storage. Fine for a demo, not for “always on.”
- **Paid Render:** ~$20/month, fully managed, persistent disk, worker, automated migrations. This is the least-ops option if you are willing to pay.
