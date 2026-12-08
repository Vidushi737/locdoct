# 01 — System Architecture

## 1. Product Scope & Non-Negotiable Constraints

**LOCDOCT** is a digital practice platform for independent local doctors and their patients, paired with **MedFind**, an honest local medicine and pharmacy discovery module.

Architectural invariants enforced across all phases:

1. **Two roles only:** `PATIENT` and `DOCTOR`. There are no hospital entities, no pharmacy accounts, and no admin/super-admin UI.
2. **PostgreSQL + PostGIS as single source of truth:** All durable domain, geospatial, audit, and outbox data lives in PostgreSQL. No mock APIs or hardcoded credentials.
3. **No fake confirmations:** Appointments, medicine enquiries, reservations, and inventory freshness reflect verified state only.
4. **Backend-enforced authorization:** Every route, query, and mutation enforces role and resource ownership server-side. Frontend guards exist solely for UX.
5. **Doctor verification without an admin role:** Verification uses a `VerificationProvider` interface (`ManualOffPlatformProvider` by default, executed via secured off-platform CLI with audit logging).

---

## 2. High-Level Topology

LOCDOCT is structured as a **modular monolith**: one deployable FastAPI backend organized by domain modules, one background worker process, and one React SPA frontend.

```text
Browser (React + Vite SPA)
   │  HTTPS / JSON (+ X-Request-ID)
   ▼
Vercel (SPA + reverse proxy for /api and /health)
   ├── /             ──► Static SPA bundle (React)
   ├── /health/*     ──► Render FastAPI health probes
   └── /api/v1/*     ──► Render FastAPI Application
                           ├── routers       (thin HTTP layer, Pydantic validation)
                           ├── services      (business rules, transaction boundaries)
                           ├── repositories  (SQLAlchemy 2.0 async data access)
                           ├── schemas       (Pydantic v2 request/response models)
                           └── core          (config, security, logging, errors, deps, rate_limit)

   FastAPI ──► Neon PostgreSQL + PostGIS (durable state, exclusion constraints, outbox)
   FastAPI ──► Render Key Value          (rate limiting, ARQ job queue, short-lived cache)
   Worker  ──► PostgreSQL / Redis / SMTP (outbox dispatcher, scheduled reminders)
   FastAPI ──► Neon Object Storage       (S3-compatible private uploads; never public)
```

Local development uses Nginx in Docker and a private filesystem volume. The background worker is part of the architecture but is deferred on the free Render plan (workers are paid-only there); see [08 — Deployment](08-deployment.md#6-free-deployment--vercel--render--neon).

---

## 3. Architectural Decisions

| Concern | Decision | Rationale |
|---|---|---|
| **Application Style** | Modular monolith with isolated domain packages (`backend/app/modules/*`) | Simple deployment and ACID cross-module transactions (e.g., booking + outbox) while keeping boundaries clean if extracted later. |
| **API Layer** | FastAPI + Pydantic v2 under `/api/v1` | Strong typing, OpenAPI generation, async I/O, structured validation errors. |
| **Persistence** | SQLAlchemy 2.0 async (`asyncpg`) + PostgreSQL 16 + PostGIS + Alembic | Full relational integrity, geospatial indexing, transactional outbox, exclusion constraints. |
| **Background Jobs** | Separate `worker` container using ARQ + Redis | Decouples SMTP/notification delivery and scheduled appointment reminders from API request lifecycles. |
| **Double-Booking Prevention** | PostgreSQL GiST exclusion constraint (`btree_gist`) + `SELECT ... FOR UPDATE` + `Idempotency-Key` | Guarantees zero double-bookings at the database level even under concurrent HTTP retries. |
| **Notifications** | Transactional outbox (`notification_outbox`) | Outbox records commit atomically with domain mutations; SMTP failures never roll back a booking. |
| **Geo Search** | PostGIS `geography(Point, 4326)` + GiST index + `ST_DWithin` / `ST_Distance` | Accurate spherical distance filtering and sorting for chambers and pharmacies. |
| **Authentication** | Short-lived access JWT (15 min) + rotating refresh token (hashed in `user_sessions`) | Immediate session revocation and refresh-token reuse detection. |
| **Password Hashing** | Argon2id | Memory-hard hashing resistant to GPU/ASIC brute-force attacks. |
| **Private File Storage** | Local private volume (dev) / S3-compatible private bucket (prod) behind `StorageBackend` interface | Medical records and verification docs are never exposed via public URLs; served only via authorized streaming endpoints with audit logging. |
| **Time Handling** | All timestamps stored as UTC `timestamptz`; chambers carry an IANA timezone (default `Asia/Kolkata`) | Avoids DST/offset bugs while generating accurate local clinic slots. |
| **Currency & Money** | `NUMERIC(10, 2)` + ISO 4217 currency code (`INR` default) | Eliminates floating-point rounding defects. |
| **Primary Keys** | UUID (v7 where supported, else v4) | Non-enumerable identifiers safe in URLs and logs. |
| **Deletion Policy** | Soft delete (`deleted_at`) on user-facing records; **never** delete audit, status history, or prescription version rows | Preserves clinical, legal, and operational traceability. |

---

## 4. Backend Module Boundaries

Each module in `backend/app/modules/` owns its `models.py`, `schemas.py`, `repository.py`, `service.py`, and `router.py`:

- `auth`: Identity, sessions, token rotation, password reset, email verification, rate-limit hooks.
- `patients`: Patient profiles, allergies, emergency contacts, saved location.
- `doctors`: Doctor profiles, qualifications, verification documents, `VerificationProvider`.
- `chambers`: Independent clinic locations (`PostGIS`), geo-search for doctors.
- `scheduling`: Weekly schedules, breaks, doctor leaves, hybrid on-demand + materialized slots.
- `appointments`: Booking transactions, idempotency, state machine, status history, doctor dashboard summary.
- `consultations`: Clinical notes, diagnoses linked to completed/confirmed appointments.
- `prescriptions`: Draft/issue/amend lifecycle, immutable `prescription_versions`, server-side PDF generation.
- `medical_records`: Private record upload/download, central `can_access_patient_records` policy, mandatory access logging.
- `medfind`: Medicine catalog, pharmacy listings (no login), inventory freshness classification, CSV/JSON import, enquiries, reservations.
- `notifications`: In-app notification inbox, transactional outbox, channel adapters (`InApp`, `Email`, `Sms` stub).
- `audit`: Append-only security and domain audit logging + `system_settings` access.

Cross-module calls go through **service interfaces or central policy functions**, never by importing another module's internal repository queries ad hoc.

---

## 5. Request Lifecycle & Error Envelope

1. **Request ID Middleware:** Accepts validated `X-Request-ID` or generates a UUID4; attaches it to structured JSON log context and echoes `X-Request-ID` in response headers.
2. **Centralized Exception Handling:** All domain, validation, HTTP, and unhandled errors serialize to:
   ```json
   {
     "error": {
       "code": "APPOINTMENT_SLOT_TAKEN",
       "message": "The selected appointment slot is no longer available.",
       "request_id": "7f3f9a1c-..."
     }
   }
   ```
3. **Health Probes:**
   - `GET /health/live`: Process liveness (no external dependency check).
   - `GET /health/ready`: Executes `SELECT 1` on PostgreSQL and `PING` on Redis; returns `200` when healthy or `503` when degraded.
