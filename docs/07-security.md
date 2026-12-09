# 07 — Security, Authorization & Privacy

## 1. Threat Model & Mitigations

| Threat | Control |
|---|---|
| **Privilege escalation / broken object-level auth (BOLA)** | Every endpoint injects `get_current_user`, enforces `require_role(PATIENT \| DOCTOR)`, and runs ownership/relationship checks in the service layer. Automated route-by-route authz matrix test in Phase 10. |
| **Credential stuffing / brute force** | Argon2id password hashing; Redis-backed sliding-window rate limits on `/auth/login`, `/auth/register/*`, `/auth/forgot-password`; progressive account+IP lockout. |
| **Refresh token theft / replay** | Refresh tokens stored hashed (SHA-256) in `user_sessions`, delivered via `HttpOnly`, `SameSite=Lax` cookie, rotated on every `/auth/refresh`. Reuse of an already-rotated token revokes the entire `family_id`. |
| **Double-booking race conditions** | PostgreSQL GiST exclusion constraint on `(chamber_id, slot_range)` + `SELECT ... FOR UPDATE` + `Idempotency-Key`. |
| **Unauthorized medical record exposure** | Central `can_access_patient_records(user, patient_id)` policy; private files never served statically; every view/download writes `medical_record_access_logs` atomically (fail-closed on log error). |
| **Malicious file uploads** | Extension + MIME allowlist (`JPEG`, `PNG`, `PDF`), magic-byte sniffing, strict size caps (`system_settings.max_upload_mb`), randomized UUID storage keys, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, pluggable malware-scan hook. |
| **Security & transport headers** | `SecurityHeadersMiddleware` injects `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, strict `Content-Security-Policy`, and HSTS when `cookie_secure` or `production` is active; OpenAPI/Swagger routes return 404 in production. |
| **User enumeration** | `/auth/forgot-password` always returns `202` with generic wording; login failures use uniform `INVALID_CREDENTIALS`. |
| **Prescription tampering** | Issued prescriptions are immutable; amendments append new `prescription_versions` rows with author and reason. |

---

## 2. Authorization Matrix

| Resource / Action | `PATIENT` | `DOCTOR` | Anonymous |
|---|---|---|---|
| Health probes (`/health/*`) | Allow | Allow | Allow |
| Public doctor profile & search | Allow (public fields only) | Allow (public fields only) | Allow (public fields only) |
| Own patient profile, allergies, contacts | Allow (own) | Deny | Deny |
| Own doctor profile, qualifications, docs | Deny | Allow (own) | Deny |
| Chambers & schedules (write) | Deny | Allow (own chambers only) | Deny |
| Book / cancel own appointment | Allow (own) | Cancel own chamber appointments | Deny |
| Confirm / reject / complete / no-show | Deny | Allow (own chamber appointments) | Deny |
| Doctor dashboard | Deny | Allow (own) | Deny |
| Consultations & prescriptions (write) | Deny | Allow (own appointments only) | Deny |
| Prescriptions (read & PDF) | Allow (own) | Allow (own issued/consulted) | Deny |
| Medical records (write/delete) | Allow (own) | Deny | Deny |
| Medical records (read/download) | Allow (own) | Allow ONLY with appointment status in (`CONFIRMED`, `COMPLETED`, `NO_SHOW`) and not `is_private` unless shared | Deny |
| MedFind catalog & availability search | Allow | Allow | Allow (read-only) |
| MedFind enquiries | Allow (own) | Deny | Deny |
| Notifications | Allow (own) | Allow (own) | Deny |

---

## 3. Doctor–Patient Relationship Policy

`can_access_patient_records(actor_user, patient_id)` is implemented once in `backend/app/core/policies.py`:
1. If `actor_user.role == 'PATIENT'`, allow iff `actor_user.patient.id == patient_id`.
2. If `actor_user.role == 'DOCTOR'`, allow iff there exists at least one `appointments` row with `doctor_id = actor_user.doctor.id`, `patient_id = patient_id`, and `status IN ('CONFIRMED', 'COMPLETED', 'NO_SHOW')`.
3. Even when (2) holds, records flagged `is_private = true` remain hidden from a doctor unless an active `medical_record_doctor_shares` row exists for that `(record_id, doctor_id)`.

---

## 4. Privacy & Compliance Notes (DPDP-Aware Design)

> **Disclaimer:** LOCDOCT is **designed with India's Digital Personal Data Protection (DPDP) Act principles in mind** (data minimization, purpose limitation, access auditing, explicit consent placeholders, and export/deletion workflows), **not as a legally certified compliance solution**. Independent legal and security review is required prior to production launch.

Key privacy safeguards:
- No public URLs for uploaded documents or medical records.
- Minimum necessary public fields on `GET /doctors/{id}` (no personal phone/email/verification docs).
- Mandatory audit trail on every sensitive medical record access (`medical_record_access_logs`).
- Secrets supplied solely through environment variables / secret managers; zero secrets committed to git.
