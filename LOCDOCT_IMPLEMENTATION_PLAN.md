# LOCDOCT — Phase-by-Phase Implementation Plan

> **Product:** LOCDOCT — a digital practice platform for independent local doctors and their patients, with the integrated **MedFind** medicine discovery module.
> **Note:** Your original spec called the platform "MediConnect". Per your instruction the site name is **LOCDOCT**; MedFind keeps its name. Rename in one place (`APP_NAME` env + frontend config) if this changes.

---

## 0. How to use this plan

- Work **one phase at a time**. Every phase ends with a **status report + your approval** before the next begins.
- Every phase has the same shape: **Goal → Steps → Deliverables → Tests → Exit criteria (Definition of Done)**.
- Nothing is "done" until it has been **run and tested**. No phase is declared complete on the basis of written code alone.
- UI styling is deliberately deferred: build functional, clean, easily restyleable screens first, then restyle with your references (see Section 13).

### Non-negotiable rules (apply to every phase)

1. Exactly two roles: `PATIENT`, `DOCTOR`.
2. No hospital entities, no pharmacy accounts, no admin dashboard.
3. All data in PostgreSQL; no mock APIs, no hardcoded credentials.
4. No fake confirmations (appointments, reservations, stock).
5. Backend enforces all authorization; frontend checks are only UX.
6. No claim of "works" without a test run you can see.

---

## 1. Phase overview

| Phase | Name | Core outcome |
|---|---|---|
| 1 | Architecture & foundation | Design docs + running skeleton (FE, BE, DB, Docker, health checks) |
| 2 | Authentication & two-role authorization | Register/login/refresh/reset, role guards |
| 3 | Patient & doctor profiles | Profiles, qualifications, verification flow, doctor photo/docs |
| 4 | Independent chamber management | Chambers (PostGIS), geo-search of doctors |
| 5 | Scheduling & appointments | Slot generation, booking without double-booking, status history |
| 6 | Consultations & prescriptions | Consultation notes, versioned prescriptions, PDF |
| 7 | Medical records & documents | Private uploads, access control, access logs |
| 8 | MedFind | Medicine/pharmacy search, inventory freshness, enquiries |
| 9 | Notifications | In-app + email via transactional outbox, reminders |
| 10 | Testing, hardening, deployment | E2E, security review, CI/CD, backups, docs |
| 11 (ongoing) | UI reference integration | Restyle to your chosen references |

> UI reference integration (Phase 11) can be **interleaved** whenever you supply references. Pages are built so that restyling never touches business logic.

---

## 2. Target architecture (decided in Phase 1, summarized here)

**Modular monolith**, one deployable backend, one frontend SPA.

```
Browser (React SPA)
   │  HTTPS / JSON
   ▼
Reverse proxy (Nginx/Caddy in prod)
   ├── /            → frontend static build
   └── /api/v1      → FastAPI app
                        ├── routers (HTTP layer, thin)
                        ├── services (business logic, transactions)
                        ├── repositories (SQLAlchemy queries)
                        ├── schemas (Pydantic I/O)
                        └── core (config, security, logging, errors)
   FastAPI ──► PostgreSQL + PostGIS   (all durable data)
   FastAPI ──► Redis                  (rate limiting, task queue/broker, short-lived cache)
   Worker  ──► PostgreSQL / Redis / SMTP   (outbox dispatcher, reminders)
   FastAPI ──► Private file storage   (local volume in dev, S3-compatible in prod; never public)
```

**Key decisions**

| Concern | Decision | Why |
|---|---|---|
| Architecture | Modular monolith, domain modules | Simple ops, easy to split later |
| Background jobs | Separate `worker` container (e.g. ARQ or Celery with Redis) | Reminders and outbox must survive API restarts |
| Double-booking | PostgreSQL **exclusion constraint** (`btree_gist`) + transactional booking | DB-level guarantee, not just app logic |
| Idempotency | `Idempotency-Key` header stored per user + endpoint | Safe retries on booking |
| Notifications | **Transactional outbox** | Email failure never rolls back a booking |
| Geo search | PostGIS `geography(Point,4326)` + GiST index, `ST_DWithin` | Accurate distance queries |
| Auth | Short-lived access JWT + rotating refresh token (hashed in `user_sessions`) | Revocable sessions |
| Passwords | Argon2id | Modern, memory-hard |
| Files | Private storage, served only via authorized streaming endpoint | No public URLs for medical data |
| Time | Store UTC (`timestamptz`); chamber has an IANA timezone (default `Asia/Kolkata`) | Correct slot generation |
| Money | `NUMERIC(10,2)` + currency code | No float errors |
| IDs | UUID (v7 preferred if available, else v4) | Safe, non-enumerable |
| Deletes | Soft delete on user-facing entities; **never** delete audit/history rows | Medical traceability |

---

## 3. Domain model (ER overview — finalized in Phase 1)

```mermaid
erDiagram
    users ||--o| patients : "is"
    users ||--o| doctors : "is"
    users ||--o{ user_sessions : has
    patients ||--o{ patient_allergies : has
    patients ||--o{ patient_emergency_contacts : has
    doctors ||--o{ doctor_qualifications : has
    doctors ||--o{ doctor_verification_documents : submits
    doctors ||--o{ chambers : owns
    chambers ||--o{ chamber_schedules : has
    chambers ||--o{ chamber_breaks : has
    doctors ||--o{ doctor_leaves : takes
    chambers ||--o{ appointment_slots : generates
    patients ||--o{ appointments : books
    doctors ||--o{ appointments : receives
    chambers ||--o{ appointments : "held at"
    appointment_slots ||--o| appointments : "reserved by"
    appointments ||--o{ appointment_status_history : logs
    appointments ||--o| consultations : "results in"
    consultations ||--o{ diagnoses : records
    consultations ||--o{ prescriptions : issues
    prescriptions ||--o{ prescription_items : contains
    prescriptions ||--o{ prescription_versions : versions
    patients ||--o{ medical_records : has
    medical_records ||--o{ medical_files : attaches
    medical_records ||--o{ medical_record_access_logs : audited_by
    medicine_categories ||--o{ medicines : groups
    medicines ||--o{ inventory : stocked_as
    pharmacies ||--o{ inventory : lists
    inventory ||--o{ medicine_batches : has
    inventory ||--o{ inventory_updates : changes
    patients ||--o{ medicine_enquiries : sends
    pharmacies ||--o{ medicine_enquiries : receives
    medicine_enquiries ||--o| reservations : "may become"
    users ||--o{ notifications : receives
    users ||--o{ audit_logs : acts
```

**Important modelling rules**

- `users` holds identity + role (`PATIENT` | `DOCTOR`, enforced by CHECK/enum). `patients` and `doctors` are 1:1 profile tables keyed to `users.id`.
- **Doctor–patient authorization is derived, not stored loosely:** a doctor may access a patient only if there is an `appointments` row linking them with status in (`CONFIRMED`, `COMPLETED`, `NO_SHOW`) — implemented as one central policy function.
- `appointments` has `UNIQUE`/exclusion constraints so one chamber + one time range cannot be double-booked while status is active.
- `prescriptions` are **append-only once issued**; an amendment creates a new `prescription_versions` row (full JSON snapshot) and bumps `version`.
- `pharmacies` are **listings only** (no `user_id`). `inventory.source` + `last_confirmed_at` drive freshness labels.
- `reservations` exist only for pharmacies with `reservation_channel` ≠ `NONE`.

---

# PHASE 1 — Architecture & Foundation

## Goal
Lock down the design on paper, then stand up a **running, verified skeleton** so every later phase builds on solid ground.

## Steps

### 1A. Repository inspection & init
1. Inspect the repo (`git status`, `ls`). If empty → `git init`, create `main` branch.
2. Create root files: `README.md`, `.gitignore`, `.editorconfig`, `.env.example`, `docker-compose.yml`, `Makefile` (shortcuts: `make up`, `make down`, `make migrate`, `make test`).
3. Create top-level folders: `backend/`, `frontend/`, `docs/`, `infra/`, `.github/workflows/`.

### 1B. Design documents (written into `docs/` **before** heavy coding)
| File | Contents |
|---|---|
| `docs/01-architecture.md` | Diagram + decisions table (Section 2 above, refined) |
| `docs/02-er-diagram.md` | Full Mermaid ER diagram, all 40+ tables |
| `docs/03-database-schema.md` | Table-by-table columns, types, constraints, indexes |
| `docs/04-api-spec.md` | Every endpoint: method, path, role, request, response, errors |
| `docs/05-frontend-routes.md` | Route map per role, guards, layouts |
| `docs/06-workflows.md` | Sequence diagrams: booking, consultation→prescription, MedFind enquiry |
| `docs/07-security.md` | Threat model, authz matrix, privacy notes |
| `docs/08-deployment.md` | Environments, containers, backup/recovery |
| `docs/09-roadmap.md` | This plan, kept up to date |

### 1C. Backend folder structure
```
backend/
  app/
    main.py                  # app factory, middleware, router mounting
    core/                    # config, security, logging, errors, deps, rate_limit
    db/                      # base, session, engine, naming conventions
    modules/
      auth/        {router.py, service.py, schemas.py, models.py}
      patients/
      doctors/
      chambers/
      scheduling/
      appointments/
      consultations/
      prescriptions/
      medical_records/
      medfind/
      notifications/
      audit/
    workers/                 # worker entrypoint, tasks
  alembic/                   # migrations
  tests/
  pyproject.toml
  Dockerfile
```

### 1D. Frontend folder structure
As in your spec (`app/ components/ layouts/ pages/{public,patient,doctor}/ features/* services/ hooks/ context/ schemas/ types/ utils/`), plus `test/` for Vitest + Testing Library setup.

### 1E. Implement the foundation
Backend:
1. FastAPI app factory, `pydantic-settings` config (all values from env).
2. SQLAlchemy 2.0 async engine/session, pool size + timeouts configured, naming convention for constraints.
3. Alembic initialized; first migration enables extensions: `postgis`, `btree_gist`, `pgcrypto`/`uuid-ossp`.
4. Structured JSON logging + **request-ID middleware** (generate/propagate `X-Request-ID`).
5. Centralized exception handlers → consistent error envelope:
   ```json
   { "error": { "code": "APPOINTMENT_SLOT_TAKEN", "message": "...", "request_id": "..." } }
   ```
6. `GET /health/live` (process up) and `GET /health/ready` (DB reachable, Redis reachable; returns 503 if not).
7. Graceful shutdown (lifespan handlers dispose engine).

Frontend:
1. Vite + React + TS + Tailwind + React Router + TanStack Query + Axios + RHF + Zod.
2. Centralized Axios client (base URL from env, request-ID, error normalization, 401 hook placeholder).
3. App shell: `PublicLayout`, `PatientLayout`, `DoctorLayout` (plain, temporary), route skeletons, `ErrorBoundary`, `NotFound`.
4. A simple **System Status** page that calls `/health/ready` to prove FE↔BE↔DB connectivity.

Infra:
1. `docker-compose.yml`: `db` (PostGIS image), `redis`, `backend`, `worker` (stub), `frontend` — each with **healthchecks** and `depends_on: condition: service_healthy`.
2. Backend and frontend Dockerfiles (multi-stage, non-root user).
3. `.env.example` with placeholders only.

### 1F. Verify (must actually run)
```bash
docker compose up --build -d
docker compose ps                      # all healthy
curl -s localhost:8000/health/live
curl -s localhost:8000/health/ready    # shows db: ok
docker compose exec backend alembic upgrade head
docker compose exec db psql -U $POSTGRES_USER -c "SELECT postgis_version();"
# stop db → /health/ready must return 503; restart → recovers
```

## Deliverables
All docs in 1B, running stack, first migration, health endpoints, FE status page.

## Tests
- Backend: health endpoints (up + db-down simulated), config loading, request-ID presence, error envelope shape.
- Frontend: renders layouts, ErrorBoundary catches error, status page shows API error state.

## Exit criteria
- [ ] `docker compose up` brings everything healthy.
- [ ] `/health/ready` reflects real DB state (verified by stopping DB).
- [ ] PostGIS confirmed enabled.
- [ ] Docs reviewed and approved by you.

**⏸ STOP — status report, wait for approval.**

---

# PHASE 2 — Authentication & Two-Role Authorization

## Goal
Secure identity for PATIENT and DOCTOR only, with backend-enforced role and resource-level guards.

## Steps
1. **Models/migration:** `users` (id, email unique citext, phone unique, password_hash, role, is_active, email_verified_at, timestamps, soft delete), `user_sessions` (id, user_id, refresh_token_hash, user_agent, ip, expires_at, revoked_at).
2. **Security core:** Argon2id hashing, JWT access (≈15 min) with `sub`, `role`, `sid`; refresh token **rotation** with reuse detection (reuse → revoke session family).
3. **Endpoints**
   - `POST /api/v1/auth/register/patient`
   - `POST /api/v1/auth/register/doctor` (creates user + empty doctor profile, `verification_status = PENDING`)
   - `POST /api/v1/auth/login`
   - `POST /api/v1/auth/refresh`
   - `POST /api/v1/auth/logout` (revokes session)
   - `POST /api/v1/auth/logout-all`
   - `POST /api/v1/auth/forgot-password` (always returns generic success; no user enumeration)
   - `POST /api/v1/auth/reset-password` (single-use, expiring token)
   - `POST /api/v1/auth/verify-email` / `resend`
   - `GET /api/v1/auth/me`
4. **Dependencies:** `get_current_user`, `require_role(PATIENT)`, `require_role(DOCTOR)`.
5. **Rate limiting** (Redis): strict on login, register, forgot-password.
6. **Brute-force protection:** progressive delay / temporary lockout per account+IP.
7. **Audit logging:** login success/failure, password reset, logout.
8. **Frontend:**
   - Auth context + token storage strategy (access token in memory; refresh via httpOnly cookie recommended — document the choice and CSRF handling).
   - Axios interceptor: on 401 → single-flight refresh → retry; on failure → logout + redirect with "session expired" message.
   - Pages: Login, Register (patient), Register (doctor, step 1 account), Forgot/Reset password.
   - `ProtectedRoute` + `RoleRoute` components; role-based redirect after login.

## Tests
- Register/login success + validation failures; duplicate email/phone.
- Wrong password, inactive user, expired/invalid/tampered JWT.
- Refresh rotation + reuse detection; logout invalidates refresh.
- Patient token on doctor endpoint → 403 (and vice versa).
- Rate-limit triggers; password-reset token single-use and expiry.
- FE: forms validation, protected routes redirect, expired-session flow.

## Exit criteria
- [ ] Both roles can register/login/logout/reset against the real DB.
- [ ] Role guard proven by tests.
- [ ] No endpoint reveals whether an email exists.

**⏸ STOP — report + approval.**

---

# PHASE 3 — Patient & Doctor Profiles

## Goal
Complete profile data for both roles, plus the doctor **verification** pipeline.

## Steps

### Patient
1. Tables: `patients` (name, DOB, gender, address, location `geography`, blood group optional, medical history text), `patient_allergies`, `patient_emergency_contacts`.
2. Endpoints: `GET/PUT /patients/me`, CRUD `/patients/me/allergies`, CRUD `/patients/me/emergency-contacts`, `PUT /patients/me/location`.

### Doctor
1. Tables: `doctors` (name, specialization, registration_number, registration_council, experience_years, bio, photo_file_id, `verification_status` enum: `UNSUBMITTED | PENDING | VERIFIED | REJECTED`, `verified_at`, `verification_notes`), `doctor_qualifications`, `doctor_verification_documents`.
2. Endpoints: `GET/PUT /doctors/me`, CRUD `/doctors/me/qualifications`, `POST /doctors/me/documents` (upload), `POST /doctors/me/submit-verification`.
3. **Verification without an admin role** (important design point — you ruled out an admin dashboard):
   - Verification is a **configured process**, not a role. Implement a `VerificationProvider` interface with:
     - `ManualOffPlatformProvider` (default): submissions are queued in DB with status `PENDING`; a platform operator completes verification **outside the two-role app** (e.g., a secured CLI command / management script `python -m app.cli verify-doctor <id> --approve/--reject --notes`), which writes an audit log.
     - Future adapters: state medical council lookup / NMC registry API.
   - Until `VERIFIED`, the doctor is **not shown as verified** and (configurable) is hidden from public search or shown with an "Unverified" badge.
4. **File uploads (secure):** type allowlist (JPEG/PNG/PDF), size caps, magic-byte validation, randomized storage names, private storage, malware-scan hook (interface), served only via authorized endpoint.
5. Public read endpoint `GET /doctors/{id}` returning **only** public fields.
6. Frontend: patient profile pages, doctor onboarding wizard (professional info → documents → submit), verification status banner.

## Tests
- Profile CRUD ownership (patient A cannot edit patient B).
- Upload validation (bad type, oversize, spoofed extension).
- Verification status transitions; unverified doctor never labeled verified in API output.
- Public doctor endpoint leaks no private fields.

## Exit criteria
- [ ] Profiles persist and validate; uploads are private.
- [ ] CLI verification flow works and is audit-logged.

**⏸ STOP — report + approval.**

---

# PHASE 4 — Independent Chamber Management

## Goal
Doctors own one or many chambers (no hospital linkage) and patients can find doctors geographically.

## Steps
1. **Tables:** `chambers` (doctor_id FK, name, address lines, city, postal_code, `location geography(Point,4326)`, phone, fee `NUMERIC`, currency, timezone, notes, slot_duration_minutes, is_active, soft delete). GiST index on `location`.
2. **Endpoints (DOCTOR):** `POST/GET/PUT/DELETE /chambers`, `GET /chambers/{id}`.
3. **Geocoding strategy:** doctor sets coordinates via map pin or address lookup (provider behind an interface; fall back to manual lat/lng). Validate lat/lng ranges.
4. **Doctor discovery (public/PATIENT):**
   `GET /doctors/search?lat&lng&radius_km&q&specialization&fee_min&fee_max&available_on&verified_only&sort=distance|fee|experience&page`
   - `ST_DWithin` filter + `ST_Distance` sort; paginated.
   - Returns chamber(s), distance, fee, verification status, next available slot (computed in Phase 5; stubbed as `null` until then — clearly returned as absent, not faked).
5. **Frontend:** doctor chamber management (list/create/edit), patient doctor-search page with filters, doctor public profile page. Map component isolated behind a wrapper (so it is swappable when you bring UI references).

## Tests
- Ownership: doctor cannot edit another doctor's chamber.
- Geo-search correctness with fixtures at known distances; radius boundaries.
- Filters and sorting; pagination; soft-deleted chambers excluded.

## Exit criteria
- [ ] Multiple chambers per doctor work.
- [ ] Nearby search returns correct, ordered results from PostGIS.

**⏸ STOP — report + approval.**

---

# PHASE 5 — Scheduling & Appointment Management

## Goal
The operational core: dynamic slots, safe booking, full status lifecycle.

## Steps

### 5A. Scheduling
1. **Tables:** `chamber_schedules` (chamber_id, weekday 0–6, open_time, close_time, slot_duration override), `chamber_breaks` (schedule_id, start, end), `doctor_leaves` (doctor_id, start_date, end_date, optional chamber_id, reason), `appointment_slots`.
2. **Slot strategy (decision):** *hybrid* —
   - Slots are **generated on demand** from schedule rules for a requested date range (pure function, unit-tested).
   - A concrete `appointment_slots` row is **materialized** when something touches it (booked, or doctor manually closes/opens it). This keeps the table small while supporting per-slot open/close.
3. Rules engine: weekly timings → minus breaks → minus leaves/unavailable dates → minus manually closed slots → minus booked slots; timezone-aware; no past slots; booking lead-time and max-advance-days from `system_settings`.
4. **Endpoints (DOCTOR):** CRUD `/chambers/{id}/schedules`, `/breaks`, `/doctors/me/leaves`, `POST /slots/{id}/close|open`.
5. **Endpoint (PUBLIC/PATIENT):** `GET /chambers/{id}/availability?from&to` → dates and slots.

### 5B. Appointments
1. **Tables:** `appointments` (patient_id, doctor_id, chamber_id, slot start/end `tstzrange`, status enum, reason, idempotency_key, timestamps), `appointment_status_history` (appointment_id, from_status, to_status, actor_user_id, reason, at).
2. **Anti-double-booking (layered):**
   1. DB **exclusion constraint**: `EXCLUDE USING gist (chamber_id WITH =, slot_range WITH &&) WHERE (status IN ('PENDING','CONFIRMED'))`.
   2. Booking in a single transaction with `SELECT ... FOR UPDATE` on the slot/chamber scope.
   3. `Idempotency-Key` header → same key returns the same appointment, no duplicate.
   4. Constraint violation mapped to a clean `409 SLOT_TAKEN`.
3. **State machine** (single service enforces legal transitions):
   ```
   PENDING   → CONFIRMED | REJECTED | CANCELLED
   CONFIRMED → COMPLETED | NO_SHOW | CANCELLED | (reschedule → new slot, same record, history logged)
   REJECTED, CANCELLED, COMPLETED, NO_SHOW → terminal
   ```
   Every transition writes `appointment_status_history` in the same transaction.
4. **Endpoints**
   - PATIENT: `POST /appointments`, `GET /appointments`, `GET /appointments/{id}`, `POST /appointments/{id}/cancel`, `POST /appointments/{id}/reschedule-request`.
   - DOCTOR: `GET /doctor/appointments?status&date`, `POST /appointments/{id}/confirm|reject|complete|no-show`, `POST /appointments/{id}/reschedule`.
   - Cancellation rules from `system_settings` (e.g., min hours before appointment).
5. **Doctor dashboard API:** `GET /doctor/dashboard` — today, pending, upcoming, counts, patient count, recent activity (earnings **omitted** until a payments feature exists; do not show fake numbers).
6. Domain events emitted (`AppointmentRequested`, `Confirmed`, ...) → written to outbox in the same transaction (consumed in Phase 9).
7. **Frontend:** patient booking flow (doctor → chamber → date → slot → confirm), my-appointments; doctor dashboard, schedule editor, appointment inbox with accept/reject/reschedule/complete/no-show.

## Tests
- Slot generation unit tests (breaks, leaves, DST-free IST, edge times, past-slot exclusion).
- **Concurrent booking test**: N parallel requests on one slot → exactly 1 success, rest 409.
- Idempotent retry; illegal state transitions rejected; history rows written.
- Cancellation-window enforcement; ownership checks.

## Exit criteria
- [ ] Concurrency test passes against real PostgreSQL.
- [ ] Status history complete for every change.

**⏸ STOP — report + approval.**

---

# PHASE 6 — Consultations & Prescriptions

## Goal
Clinical documentation and **immutable-by-versioning** digital prescriptions.

## Steps
1. **Tables:** `consultations` (appointment_id unique, doctor_id, patient_id, chief_complaint, symptoms, observations, notes, follow_up_recommendation, follow_up_date, consulted_at), `diagnoses` (consultation_id, description, optional ICD-10 code, type), `prescriptions` (consultation_id, number, status `DRAFT|ISSUED|AMENDED|CANCELLED`, version, issued_at), `prescription_items` (medicine_name, generic_name, strength, dosage_form, dosage, frequency, duration, food_instruction enum, instructions, optional `medicine_id` link to MedFind catalog), `prescription_versions` (prescription_id, version, snapshot JSONB, created_by, created_at, reason).
2. **Rules:**
   - Consultation can be created only by the doctor of a `CONFIRMED`/`COMPLETED` appointment.
   - `DRAFT` is freely editable; `ISSUE` freezes it and writes version 1.
   - **Amend** = new version snapshot + incremented version; previous versions remain readable. No in-place overwrite of an issued prescription.
   - No AI diagnosis, no auto-suggested treatment, no auto-substitution.
3. **Endpoints**
   - DOCTOR: `POST /appointments/{id}/consultation`, `PUT /consultations/{id}`, `POST /consultations/{id}/prescriptions`, `PUT /prescriptions/{id}` (draft), `POST /prescriptions/{id}/issue`, `POST /prescriptions/{id}/amend`, `GET /prescriptions/{id}/versions`.
   - PATIENT: `GET /prescriptions`, `GET /prescriptions/{id}`.
   - Both (authorized): `GET /prescriptions/{id}/pdf`.
4. **PDF generation:** server-side (WeasyPrint or ReportLab) with doctor/chamber details, registration number, verification-aware header, QR/verification code, version number, "amended" marker. Never indicates "verified" for an unverified doctor.
5. **Medicine name autocomplete** for the prescription form from `medicines` (free-text still allowed).
6. Emit `PrescriptionIssued` event → patient notification (Phase 9).
7. **Frontend:** consultation form (after completing appointment), prescription builder (dynamic item rows via RHF `useFieldArray`), previous prescriptions, version history viewer, print/download.

## Tests
- Only the consulting doctor can create/issue; other doctors → 403.
- Issued prescription cannot be edited; amendment creates version; history retained.
- PDF endpoint returns valid PDF with correct content; patient can only fetch own.

## Exit criteria
- [ ] Full consultation → prescription → PDF flow works and is audit-logged.

**⏸ STOP — report + approval.**

---

# PHASE 7 — Medical Records & Document Management

## Goal
Private, auditable medical record storage with strict relationship-based access.

## Steps
1. **Tables:** `medical_records` (patient_id, type, title, description, recorded_by_user_id, source: `PATIENT_UPLOAD|CONSULTATION`), `medical_files` (record_id, storage_key, original_name, mime, size, sha256, uploaded_by), `medical_record_access_logs` (record_id/file_id, accessor_user_id, action `VIEW|DOWNLOAD|UPLOAD|DELETE`, ip, at).
2. **Central access policy** (`can_access_patient_records(user, patient)`):
   - PATIENT: own records only.
   - DOCTOR: only if an authorized appointment/consultation relationship exists (rule defined in Phase 1 doc); scoped to records visible to doctors; patient-marked "private" documents hidden unless the patient shares them (optional `shared_with_doctor_ids`).
3. **Endpoints:** `POST /medical-records`, `GET /medical-records`, `POST /medical-records/{id}/files`, `GET /files/{id}/download` (authorized stream, short-lived), `DELETE` (soft), doctor view: `GET /doctor/patients`, `GET /doctor/patients/{id}/summary`, `GET /doctor/patients/{id}/records`.
4. Every read/download writes an access log (**same request**, failure to log → request fails closed for sensitive downloads).
5. Encryption: TLS in transit; at-rest via encrypted volume / S3 SSE; optional application-level encryption of file bytes with a key from env/KMS (document tradeoffs).
6. **Frontend:** patient records page with upload/list/download; doctor patient list + patient summary (allergies, history, prior consultations, prescriptions, reports); patient-visible "who accessed my records" log.

## Tests
- Unauthorized access matrix: patient→other patient, doctor→unrelated patient, anonymous → all denied.
- Access log written for every view/download.
- Upload validation and path traversal attempts.

## Exit criteria
- [ ] Authorization matrix test suite green.
- [ ] No file reachable by a public/static URL.

**⏸ STOP — report + approval.**

---

# PHASE 8 — MedFind (Medicine & Pharmacy Discovery)

## Goal
Help patients find prescribed medicines nearby, **honestly** representing data freshness and without pharmacy accounts.

## Steps
1. **Tables:** `medicine_categories`, `medicines` (brand_name, generic_name, strength, dosage_form, manufacturer, `requires_prescription` / schedule flag, `pg_trgm` + full-text indexes), `pharmacies` (name, address, `location geography`, phone, hours JSONB, `verification_status`, `reservation_channel` enum `NONE|PHONE_ONLY|API|EMAIL_VERIFIED`), `inventory` (pharmacy_id, medicine_id, quantity, price `NUMERIC`, source enum `VERIFIED_IMPORT|PLATFORM_UPDATE|PARTNER_API`, last_confirmed_at), `medicine_batches` (batch_no, expiry_date, qty), `inventory_updates` (audit trail of every change), `medicine_enquiries`, `reservations`.
2. **Freshness classification** (computed server-side, thresholds in `system_settings`):
   | Label | Rule |
   |---|---|
   | `RECENTLY_CONFIRMED` | `last_confirmed_at` within fresh window (e.g. 24h) and qty > 0 |
   | `STALE` | confirmed but older than window — shown with date and warning |
   | `UNAVAILABLE` | confirmed qty = 0 |
   | `UNKNOWN` | no inventory data |
   UI never says "in stock" for `STALE`/`UNKNOWN`; always shows "last confirmed <time>".
3. **Data ingestion (no pharmacy login):** CLI/management commands + importer for **verified CSV/JSON imports** (validation, dedupe, `inventory_updates` log), and a `PartnerInventoryAdapter` interface for future pharmacy APIs. No UI for pharmacies. Use only real/licensed or synthetic dev data — never invented "real" pharmacies presented as genuine.
4. **Endpoints**
   - `GET /medfind/medicines/search?q&strength&form&category` (brand + generic, fuzzy).
   - `GET /medfind/pharmacies/nearby?lat&lng&radius_km&medicine_id&sort=distance|price`
   - `GET /medfind/medicines/{id}/availability?lat&lng` (price comparison where data is reliable).
   - `POST /medfind/enquiries` (PATIENT): allowed only for pharmacies with a **supported channel**; otherwise returns `422 NO_SUPPORTED_CHANNEL` plus contact details.
   - `GET /medfind/enquiries`, `GET /medfind/enquiries/{id}`.
5. **Enquiry/reservation honesty:** statuses `SENT → ACKNOWLEDGED → CONFIRMED_AVAILABLE | UNAVAILABLE | EXPIRED`. A reservation row exists **only** when an external channel actually confirmed. No "reserved" text otherwise.
6. **Prescription linkage:** "Find these medicines" button on an issued prescription pre-fills searches. **Never auto-substitutes**; may show other brands/strengths of the *same generic* only as clearly labeled information, and never suggest changing the prescription. Regulated/Schedule medicines require a valid prescription reference for enquiries.
7. **Frontend:** search page, results with freshness badges, pharmacy detail (address, phone, hours, distance, "call"/"open in maps"), enquiry form/status, prescription → MedFind handoff.

## Tests
- Search relevance (brand/generic/typo), filters, geo ordering.
- Freshness classification at boundary times.
- Enquiry blocked/allowed per channel; no reservation created without channel.
- Regulated medicine requires prescription link; no substitution endpoints exist.

## Exit criteria
- [ ] Stale/unknown stock is never displayed as available.
- [ ] No pharmacy-facing UI or auth anywhere.

**⏸ STOP — report + approval.**

---

# PHASE 9 — Notifications

## Goal
Reliable in-app + email notifications decoupled from core transactions.

## Steps
1. **Tables:** `notifications` (user_id, type, title, body, data JSONB, read_at), `notification_outbox` (id, event_type, payload, channel, status `PENDING|SENT|FAILED|DEAD`, attempts, next_attempt_at, last_error, idempotency key).
2. **Transactional outbox:** business services insert outbox rows **in the same DB transaction** as the state change. A **worker** polls with `FOR UPDATE SKIP LOCKED`, renders, delivers, marks sent. Failure → exponential backoff retry → dead-letter after N attempts. **A failed email never rolls back a booking.**
3. **Channel adapters:** `InAppChannel`, `EmailChannel` (SMTP / provider via env; Mailhog/Mailpit in dev), `SmsChannel` (interface + no-op implementation only).
4. **Event → notification matrix** exactly per your spec (patient: requested/confirmed/rejected/rescheduled/reminder/new prescription/follow-up/enquiry updates; doctor: new request/cancellation/upcoming reminder/reschedule request).
5. **Scheduled jobs:** appointment reminders (e.g., 24h and 2h before, deduped), follow-up reminders.
6. **Endpoints:** `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all`, `GET /notifications/unread-count`, notification preferences (optional).
7. **Frontend:** notification bell, list, polling via TanStack Query (SSE/WebSocket considered later), mark-as-read.

## Tests
- Outbox row created in same transaction; rolled back together on failure.
- SMTP down → booking still succeeds, outbox retries, eventually dead-letters.
- Reminder dedupe; no duplicate sends on worker restart.

## Exit criteria
- [ ] Email-failure scenario proven by test.
- [ ] Reminders fire once.

**⏸ STOP — report + approval.**

---

# PHASE 10 — Testing, Security Hardening & Deployment

## Goal
Prove it works, harden it, and make it deployable and recoverable.

## Steps

### 10A. Test completeness
- Backend (pytest + real PostgreSQL via testcontainers/compose): all areas listed in your spec; coverage report; target ≥ 80% on services.
- Frontend (Vitest + Testing Library + MSW only for **unit tests**, never as a runtime backend).
- **E2E (Playwright)** for the 16-step flow in your spec, run against the full Docker stack.
- Resilience tests: DB downtime (readiness 503 + recovery), duplicate requests, invalid/expired auth, concurrent booking, email failure, unauthorized access.

### 10B. Security hardening
- Dependency audit (`pip-audit`, `npm audit`), static analysis (`bandit`, ESLint security rules), secret scanning.
- Security headers (CSP, HSTS, X-Content-Type-Options, frame protections), CORS allowlist, cookie flags, CSRF review.
- Rate limits reviewed per endpoint; upload hardening re-verified; verbose errors off in prod.
- Authorization audit: automated test iterating **every route** against role/ownership expectations.
- Privacy review: data minimization, retention settings, patient data export/delete workflow outline (DPDP-aware), consent text placeholders. **Documented as "designed with DPDP in mind — requires legal review", not as certified compliance.**

### 10C. Reliability
- Connection pool tuning, statement/lock timeouts, graceful shutdown tested, retry policies documented, log aggregation format finalized.

### 10D. Deployment
- Production compose/overlay, Nginx/Caddy with TLS, secrets via env/secret manager, non-root containers.
- `.env.example` complete; `docs/08-deployment.md` with exact commands.
- **Backups:** scheduled `pg_dump` + WAL archiving guidance, file-storage backup, **tested restore runbook** (restore into a scratch DB and verify).
- **GitHub Actions CI:** lint → type-check (mypy/tsc) → backend tests → frontend tests → build images → (optional) E2E on PR.
- Seed script for **synthetic** development data only.

## Exit criteria
- [ ] Full E2E passes in CI.
- [ ] Restore drill executed successfully.
- [ ] All docs current; README has one-command start.

**⏸ STOP — final report.**

---

# PHASE 11 — UI Reference Integration (runs whenever you supply references)

## How we will do this
1. You provide screenshots / URLs / component code / library names.
2. I analyze each: layout, spacing scale, typography, color tokens, radii, shadows, states, responsive breakpoints, interactions.
3. Extract a **design-token layer** (Tailwind theme + CSS variables) so restyling is global, not page-by-page.
4. Rebuild shared primitives first (Button, Input, Select, Modal, Table, Badge, Card, Calendar, Toast), then layouts, then pages.
5. Wire the new UI to the **existing hooks/services** — no business logic moves into components.
6. Verify responsive behavior (mobile/tablet/desktop), accessibility (labels, focus, contrast), and re-run FE tests + E2E.
7. Rule: **never remove or fake functionality to match a design**; if a design needs data the API lacks, we extend the API properly.

---

## 4. API conventions (apply from Phase 2)

- Base path `/api/v1`, JSON only, cursor or page/limit pagination with consistent envelope.
- Consistent error envelope + stable machine-readable `code`s.
- Idempotency-Key on all state-creating booking/enquiry endpoints.
- OpenAPI docs enabled in dev, disabled/protected in prod.
- Pydantic v2 validation on all input; Zod mirrors on the frontend (types generated from OpenAPI where practical).

## 5. Authorization matrix (summary)

| Resource | PATIENT | DOCTOR | Anonymous |
|---|---|---|---|
| Public doctor profile / search | ✅ | ✅ | ✅ (limited fields) |
| Own profile | ✅ | ✅ | ❌ |
| Chambers/schedules (write) | ❌ | ✅ own only | ❌ |
| Book appointment | ✅ | ❌ | ❌ |
| Manage appointment status | cancel own | ✅ own appointments | ❌ |
| Consultations / prescriptions (write) | ❌ | ✅ own consultations only | ❌ |
| Prescriptions (read) | ✅ own | ✅ own issued | ❌ |
| Patient records | ✅ own | ✅ only with authorized relationship | ❌ |
| MedFind search | ✅ | ✅ | ✅ (read-only, no enquiry) |
| MedFind enquiry | ✅ | ❌ | ❌ |

## 6. Suggested `system_settings` keys
`cancellation_min_hours`, `booking_max_advance_days`, `booking_min_lead_minutes`, `inventory_fresh_window_hours`, `inventory_stale_window_days`, `reminder_offsets_minutes`, `verified_only_search_default`, `max_upload_mb`, `allowed_upload_mime_types`.

## 7. Risk register

| Risk | Mitigation |
|---|---|
| Doctor verification without an admin role | Pluggable provider + off-platform CLI workflow; unverified never labeled verified |
| MedFind data is sparse/outdated | Freshness labels, "contact pharmacy" fallback, import pipeline, no fake data |
| Double-booking races | DB exclusion constraint + transaction + idempotency + concurrency test |
| Sensitive data exposure | Central access policy, audit logs, private storage, route-by-route authz tests |
| Scope creep (payments, video calls, SMS) | Explicitly out of scope; adapter interfaces only |
| Legal/regulatory claims | Documented as "privacy-aware design"; legal review required before launch |
| Geocoding/map vendor lock-in | Provider interfaces; manual lat/lng fallback |

## 8. Out of scope (for v1)
Hospitals/affiliations, pharmacy accounts/dashboards, admin/super-admin UI, online payments (earnings widget hidden until built), video consultation, automated diagnosis, auto medicine substitution, native mobile apps.

## 9. Definition of Done (per phase)
1. Code complete and reviewed.
2. Migrations apply cleanly on a fresh DB **and** on the previous phase's DB.
3. Relevant automated tests written **and run** (results reported honestly).
4. Real endpoints exercised against the running stack.
5. Errors fixed, docs updated.
6. Status report delivered → **your approval** → next phase.

## 10. Immediate next step
Say **"Start Phase 1"** and I will: inspect your repository, produce the architecture/ER/schema/API/route/security/deployment documents, then build and verify the running foundation and stop for your approval.
