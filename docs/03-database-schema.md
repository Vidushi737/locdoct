# 03 — Database Schema Specification

All tables reside in PostgreSQL 16 with `postgis`, `btree_gist`, `pgcrypto`, `uuid-ossp`, `citext`, and `pg_trgm` enabled.
Conventions:
- **Primary keys:** `UUID` (`gen_random_uuid()` or UUIDv7 in app layer).
- **Timestamps:** `TIMESTAMPTZ` stored in UTC.
- **Soft deletes:** `deleted_at TIMESTAMPTZ NULL` on user-facing entities; audit/history tables are append-only.
- **Naming conventions:** `pk_<table>`, `fk_<table>_<col>_<ref>`, `uq_<table>_<cols>`, `ix_<table>_<cols>`, `ck_<table>_<name>`.

---

## 1. Identity & Authentication (Phase 2)

### `users`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `email` | `CITEXT` | `NOT NULL, UNIQUE` | Case-insensitive unique |
| `phone` | `VARCHAR(20)` | `NOT NULL, UNIQUE` | E.164 normalized |
| `password_hash` | `TEXT` | `NOT NULL` | Argon2id |
| `role` | `VARCHAR(16)` | `NOT NULL, CHECK (role IN ('PATIENT','DOCTOR'))` | Strictly two roles |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `email_verified_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | Soft delete |

### `user_sessions`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | Session ID (`sid` claim) |
| `user_id` | `UUID` | `FK -> users.id NOT NULL` | Index |
| `family_id` | `UUID` | `NOT NULL` | Rotation family for reuse detection |
| `refresh_token_hash` | `VARCHAR(128)` | `NOT NULL, UNIQUE` | SHA-256 of refresh token |
| `user_agent` | `TEXT` | `NULL` | |
| `ip_address` | `INET` | `NULL` | |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | |
| `rotated_at` | `TIMESTAMPTZ` | `NULL` | Set when rotated |
| `revoked_at` | `TIMESTAMPTZ` | `NULL` | Set on logout or reuse detection |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `email_verification_tokens`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `user_id` | `UUID` | `FK -> users.id NOT NULL` | Index |
| `token_hash` | `VARCHAR(128)` | `NOT NULL, UNIQUE` | Single-use hash |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | |
| `used_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `password_reset_tokens`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `user_id` | `UUID` | `FK -> users.id NOT NULL` | Index |
| `token_hash` | `VARCHAR(128)` | `NOT NULL, UNIQUE` | Single-use hash |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | |
| `used_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

---

## 2. Shared Private Files (Phase 3)

### `stored_files`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `uploaded_by_user_id` | `UUID` | `FK -> users.id NOT NULL` | |
| `storage_backend` | `VARCHAR(32)` | `NOT NULL` | `local | s3` |
| `storage_key` | `TEXT` | `NOT NULL, UNIQUE` | Randomized key; never user path |
| `original_filename` | `VARCHAR(255)` | `NOT NULL` | Sanitized display name |
| `mime_type` | `VARCHAR(128)` | `NOT NULL` | Validated by magic bytes |
| `size_bytes` | `BIGINT` | `NOT NULL` | |
| `sha256` | `CHAR(64)` | `NOT NULL` | Integrity checksum |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

---

## 3. Patient & Doctor Profiles (Phase 3)

### `patients`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `user_id` | `UUID` | `FK -> users.id NOT NULL, UNIQUE` | 1:1 with `users` |
| `full_name` | `VARCHAR(160)` | `NOT NULL` | |
| `date_of_birth` | `DATE` | `NULL` | |
| `gender` | `VARCHAR(32)` | `NULL` | |
| `blood_group` | `VARCHAR(8)` | `NULL` | Optional |
| `address_line1` | `TEXT` | `NULL` | |
| `city` | `VARCHAR(100)` | `NULL` | |
| `postal_code` | `VARCHAR(20)` | `NULL` | |
| `location` | `GEOGRAPHY(Point, 4326)` | `NULL` | GiST index |
| `medical_history_summary` | `TEXT` | `NULL` | Self-reported summary |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### `patient_allergies`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `patient_id` | `UUID` | `FK -> patients.id NOT NULL` | Index |
| `allergen` | `VARCHAR(160)` | `NOT NULL` | |
| `reaction` | `TEXT` | `NULL` | |
| `severity` | `VARCHAR(24)` | `NULL, CHECK (severity IN ('MILD','MODERATE','SEVERE'))` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### `patient_emergency_contacts`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `patient_id` | `UUID` | `FK -> patients.id NOT NULL` | Index |
| `name` | `VARCHAR(160)` | `NOT NULL` | |
| `relationship` | `VARCHAR(80)` | `NOT NULL` | |
| `phone` | `VARCHAR(20)` | `NOT NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### `doctors`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `user_id` | `UUID` | `FK -> users.id NOT NULL, UNIQUE` | 1:1 with `users` |
| `full_name` | `VARCHAR(160)` | `NOT NULL` | |
| `specialization` | `VARCHAR(120)` | `NOT NULL DEFAULT ''` | Index / trigram |
| `registration_number` | `VARCHAR(80)` | `NULL` | Medical council reg no. |
| `registration_council` | `VARCHAR(120)` | `NULL` | |
| `experience_years` | `INTEGER` | `NOT NULL DEFAULT 0, CHECK (experience_years >= 0)` | |
| `bio` | `TEXT` | `NULL` | |
| `photo_file_id` | `UUID` | `FK -> stored_files.id NULL` | |
| `verification_status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'UNSUBMITTED', CHECK (verification_status IN ('UNSUBMITTED','PENDING','VERIFIED','REJECTED'))` | Index |
| `verified_at` | `TIMESTAMPTZ` | `NULL` | |
| `verification_notes` | `TEXT` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### `doctor_qualifications`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `doctor_id` | `UUID` | `FK -> doctors.id NOT NULL` | Index |
| `degree` | `VARCHAR(120)` | `NOT NULL` | e.g., MBBS, MD |
| `institution` | `VARCHAR(200)` | `NOT NULL` | |
| `completion_year` | `INTEGER` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### `doctor_verification_documents`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `doctor_id` | `UUID` | `FK -> doctors.id NOT NULL` | Index |
| `file_id` | `UUID` | `FK -> stored_files.id NOT NULL` | Private file |
| `document_type` | `VARCHAR(64)` | `NOT NULL` | e.g., `MEDICAL_REGISTRATION`, `DEGREE_CERTIFICATE`, `GOVT_ID` |
| `submitted_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

---

## 4. Chambers & Scheduling (Phases 4–5)

### `chambers`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `doctor_id` | `UUID` | `FK -> doctors.id NOT NULL` | Index |
| `name` | `VARCHAR(160)` | `NOT NULL` | Independent clinic name |
| `address_line1` | `TEXT` | `NOT NULL` | |
| `address_line2` | `TEXT` | `NULL` | |
| `city` | `VARCHAR(100)` | `NOT NULL` | |
| `postal_code` | `VARCHAR(20)` | `NOT NULL` | |
| `location` | `GEOGRAPHY(Point, 4326)` | `NOT NULL` | GiST index `ix_chambers_location` |
| `phone` | `VARCHAR(20)` | `NULL` | |
| `consultation_fee` | `NUMERIC(10, 2)` | `NOT NULL, CHECK (consultation_fee >= 0)` | |
| `currency` | `CHAR(3)` | `NOT NULL DEFAULT 'INR'` | |
| `timezone` | `VARCHAR(64)` | `NOT NULL DEFAULT 'Asia/Kolkata'` | IANA timezone |
| `slot_duration_minutes` | `INTEGER` | `NOT NULL DEFAULT 15, CHECK (slot_duration_minutes BETWEEN 5 AND 240)` | |
| `notes` | `TEXT` | `NULL` | |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### `chamber_schedules`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `chamber_id` | `UUID` | `FK -> chambers.id NOT NULL` | Index |
| `weekday` | `SMALLINT` | `NOT NULL, CHECK (weekday BETWEEN 0 AND 6)` | 0=Monday .. 6=Sunday |
| `open_time` | `TIME` | `NOT NULL` | Local chamber time |
| `close_time` | `TIME` | `NOT NULL, CHECK (close_time > open_time)` | |
| `slot_duration_override_minutes` | `INTEGER` | `NULL` | |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### `chamber_breaks`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `schedule_id` | `UUID` | `FK -> chamber_schedules.id NOT NULL` | Index |
| `start_time` | `TIME` | `NOT NULL` | |
| `end_time` | `TIME` | `NOT NULL, CHECK (end_time > start_time)` | |
| `label` | `VARCHAR(80)` | `NULL` | |

### `doctor_leaves`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `doctor_id` | `UUID` | `FK -> doctors.id NOT NULL` | Index |
| `chamber_id` | `UUID` | `FK -> chambers.id NULL` | NULL = all doctor's chambers |
| `start_date` | `DATE` | `NOT NULL` | |
| `end_date` | `DATE` | `NOT NULL, CHECK (end_date >= start_date)` | |
| `reason` | `TEXT` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### `appointment_slots`
Materialized only when closed/opened manually or booked.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `chamber_id` | `UUID` | `FK -> chambers.id NOT NULL` | |
| `slot_range` | `TSTZRANGE` | `NOT NULL` | |
| `status` | `VARCHAR(16)` | `NOT NULL, CHECK (status IN ('OPEN','CLOSED','BOOKED'))` | |
| `updated_by_user_id` | `UUID` | `FK -> users.id NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| *Constraint* | `EXCLUDE USING gist (chamber_id WITH =, slot_range WITH &&)` | | Prevents overlapping materialized slots |

---

## 5. Appointments (Phase 5)

### `appointments`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `patient_id` | `UUID` | `FK -> patients.id NOT NULL` | Index `(patient_id, status)` |
| `doctor_id` | `UUID` | `FK -> doctors.id NOT NULL` | Index `(doctor_id, status)` |
| `chamber_id` | `UUID` | `FK -> chambers.id NOT NULL` | Index |
| `slot_id` | `UUID` | `FK -> appointment_slots.id NULL` | |
| `slot_range` | `TSTZRANGE` | `NOT NULL` | UTC start/end range |
| `status` | `VARCHAR(24)` | `NOT NULL, CHECK (status IN ('PENDING','CONFIRMED','REJECTED','CANCELLED','COMPLETED','NO_SHOW'))` | |
| `reason` | `TEXT` | `NULL` | Patient's visit reason |
| `cancellation_reason` | `TEXT` | `NULL` | |
| `idempotency_key` | `VARCHAR(128)` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| *Constraint* | `EXCLUDE USING gist (chamber_id WITH =, slot_range WITH &&) WHERE (status IN ('PENDING','CONFIRMED'))` | | **Anti-double-booking guarantee** |

### `appointment_status_history`
Append-only audit log of every appointment transition.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `appointment_id` | `UUID` | `FK -> appointments.id NOT NULL` | Index |
| `from_status` | `VARCHAR(24)` | `NULL` | NULL on creation |
| `to_status` | `VARCHAR(24)` | `NOT NULL` | |
| `from_slot_range` | `TSTZRANGE` | `NULL` | Populated on reschedule |
| `to_slot_range` | `TSTZRANGE` | `NULL` | Populated on reschedule |
| `actor_user_id` | `UUID` | `FK -> users.id NOT NULL` | |
| `reason` | `TEXT` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `appointment_reschedule_requests`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `appointment_id` | `UUID` | `FK -> appointments.id NOT NULL` | Index |
| `requested_by_user_id` | `UUID` | `FK -> users.id NOT NULL` | |
| `proposed_slot_range` | `TSTZRANGE` | `NOT NULL` | |
| `status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'PENDING', CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED'))` | |
| `reason` | `TEXT` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `resolved_at` | `TIMESTAMPTZ` | `NULL` | |

### `idempotency_keys`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `user_id` | `UUID` | `FK -> users.id NOT NULL` | |
| `endpoint` | `VARCHAR(128)` | `NOT NULL` | |
| `key` | `VARCHAR(128)` | `NOT NULL` | |
| `request_hash` | `CHAR(64)` | `NOT NULL` | Detect payload mismatch |
| `response_status` | `INTEGER` | `NOT NULL` | |
| `response_body` | `JSONB` | `NOT NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | |
| *Unique* | `(user_id, endpoint, key)` | | |

---

## 6. Consultations & Prescriptions (Phase 6)

### `consultations`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `appointment_id` | `UUID` | `FK -> appointments.id NOT NULL, UNIQUE` | 1:1 with eligible appointment |
| `doctor_id` | `UUID` | `FK -> doctors.id NOT NULL` | Index |
| `patient_id` | `UUID` | `FK -> patients.id NOT NULL` | Index |
| `chief_complaint` | `TEXT` | `NOT NULL` | |
| `symptoms` | `TEXT` | `NULL` | |
| `observations` | `TEXT` | `NULL` | |
| `notes` | `TEXT` | `NULL` | |
| `follow_up_recommendation` | `TEXT` | `NULL` | |
| `follow_up_date` | `DATE` | `NULL` | |
| `consulted_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `diagnoses`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `consultation_id` | `UUID` | `FK -> consultations.id NOT NULL` | Index |
| `description` | `TEXT` | `NOT NULL` | |
| `icd10_code` | `VARCHAR(16)` | `NULL` | Optional |
| `diagnosis_type` | `VARCHAR(24)` | `NOT NULL DEFAULT 'PRIMARY', CHECK (diagnosis_type IN ('PRIMARY','SECONDARY','PROVISIONAL'))` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `prescriptions`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `consultation_id` | `UUID` | `FK -> consultations.id NOT NULL` | Index |
| `prescription_number` | `VARCHAR(48)` | `NOT NULL, UNIQUE` | Human-readable Rx ID |
| `status` | `VARCHAR(16)` | `NOT NULL DEFAULT 'DRAFT', CHECK (status IN ('DRAFT','ISSUED','AMENDED','CANCELLED'))` | |
| `version` | `INTEGER` | `NOT NULL DEFAULT 0` | 0 while draft; >= 1 once issued |
| `issued_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `prescription_items`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `prescription_id` | `UUID` | `FK -> prescriptions.id NOT NULL` | Index |
| `medicine_id` | `UUID` | `FK -> medicines.id NULL` | Optional link to MedFind catalog |
| `medicine_name` | `VARCHAR(200)` | `NOT NULL` | |
| `generic_name` | `VARCHAR(200)` | `NULL` | |
| `strength` | `VARCHAR(80)` | `NULL` | |
| `dosage_form` | `VARCHAR(80)` | `NULL` | |
| `dosage` | `VARCHAR(120)` | `NOT NULL` | |
| `frequency` | `VARCHAR(120)` | `NOT NULL` | |
| `duration` | `VARCHAR(120)` | `NOT NULL` | |
| `food_instruction` | `VARCHAR(24)` | `NOT NULL DEFAULT 'ANYTIME', CHECK (food_instruction IN ('BEFORE_FOOD','AFTER_FOOD','WITH_FOOD','EMPTY_STOMACH','ANYTIME'))` | |
| `instructions` | `TEXT` | `NULL` | |
| `sort_order` | `INTEGER` | `NOT NULL DEFAULT 0` | |

### `prescription_versions`
Append-only snapshots created on `ISSUE` and every `AMEND`.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `prescription_id` | `UUID` | `FK -> prescriptions.id NOT NULL` | |
| `version` | `INTEGER` | `NOT NULL` | |
| `snapshot` | `JSONB` | `NOT NULL` | Complete Rx + doctor + chamber + items snapshot |
| `reason` | `TEXT` | `NULL` | Required for amendments |
| `created_by_user_id` | `UUID` | `FK -> users.id NOT NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| *Unique* | `(prescription_id, version)` | | |

---

## 7. Medical Records & Audit Logs (Phase 7)

### `medical_records`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `patient_id` | `UUID` | `FK -> patients.id NOT NULL` | Index |
| `recorded_by_user_id` | `UUID` | `FK -> users.id NOT NULL` | |
| `record_type` | `VARCHAR(32)` | `NOT NULL` | `LAB_REPORT | IMAGING | DISCHARGE_SUMMARY | PRESCRIPTION_SCAN | OTHER` |
| `source` | `VARCHAR(24)` | `NOT NULL, CHECK (source IN ('PATIENT_UPLOAD','CONSULTATION'))` | |
| `title` | `VARCHAR(200)` | `NOT NULL` | |
| `description` | `TEXT` | `NULL` | |
| `is_private` | `BOOLEAN` | `NOT NULL DEFAULT false` | Hidden from doctors unless explicitly shared |
| `recorded_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### `medical_files`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `record_id` | `UUID` | `FK -> medical_records.id NOT NULL` | Index |
| `storage_backend` | `VARCHAR(32)` | `NOT NULL` | |
| `storage_key` | `TEXT` | `NOT NULL, UNIQUE` | Private object key |
| `original_name` | `VARCHAR(255)` | `NOT NULL` | |
| `mime_type` | `VARCHAR(128)` | `NOT NULL` | |
| `size_bytes` | `BIGINT` | `NOT NULL` | |
| `sha256` | `CHAR(64)` | `NOT NULL` | |
| `uploaded_by_user_id` | `UUID` | `FK -> users.id NOT NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### `medical_record_doctor_shares`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `record_id` | `UUID` | `FK -> medical_records.id NOT NULL` | |
| `doctor_id` | `UUID` | `FK -> doctors.id NOT NULL` | |
| `granted_by_patient_id` | `UUID` | `FK -> patients.id NOT NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `revoked_at` | `TIMESTAMPTZ` | `NULL` | |
| *Unique* | `(record_id, doctor_id)` | | |

### `medical_record_access_logs`
Append-only; fail-closed on sensitive download if write fails.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `record_id` | `UUID` | `FK -> medical_records.id NOT NULL` | Index |
| `file_id` | `UUID` | `FK -> medical_files.id NULL` | |
| `accessor_user_id` | `UUID` | `FK -> users.id NOT NULL` | Index |
| `action` | `VARCHAR(16)` | `NOT NULL, CHECK (action IN ('VIEW','DOWNLOAD','UPLOAD','DELETE'))` | |
| `ip_address` | `INET` | `NULL` | |
| `user_agent` | `TEXT` | `NULL` | |
| `accessed_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

---

## 8. MedFind (Phase 8)

### `medicine_categories`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `name` | `VARCHAR(120)` | `NOT NULL, UNIQUE` | |
| `slug` | `VARCHAR(120)` | `NOT NULL, UNIQUE` | |

### `medicines`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `category_id` | `UUID` | `FK -> medicine_categories.id NULL` | Index |
| `brand_name` | `VARCHAR(200)` | `NOT NULL` | GIN trigram + FTS index |
| `generic_name` | `VARCHAR(200)` | `NOT NULL` | GIN trigram + FTS index |
| `strength` | `VARCHAR(80)` | `NOT NULL` | |
| `dosage_form` | `VARCHAR(80)` | `NOT NULL` | Tablet, Syrup, etc. |
| `manufacturer` | `VARCHAR(200)` | `NULL` | |
| `requires_prescription` | `BOOLEAN` | `NOT NULL DEFAULT false` | |
| `schedule_class` | `VARCHAR(32)` | `NULL` | e.g., `H`, `H1`, `X` |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `pharmacies`
Listings only — **no `user_id`**.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `name` | `VARCHAR(200)` | `NOT NULL` | |
| `address_line1` | `TEXT` | `NOT NULL` | |
| `city` | `VARCHAR(100)` | `NOT NULL` | |
| `postal_code` | `VARCHAR(20)` | `NOT NULL` | |
| `location` | `GEOGRAPHY(Point, 4326)` | `NOT NULL` | GiST index |
| `phone` | `VARCHAR(20)` | `NULL` | |
| `email` | `CITEXT` | `NULL` | For `EMAIL_VERIFIED` enquiry channel |
| `hours_json` | `JSONB` | `NOT NULL DEFAULT '{}'` | Operating hours |
| `verification_status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'UNVERIFIED', CHECK (verification_status IN ('UNVERIFIED','VERIFIED','SUSPENDED'))` | |
| `reservation_channel` | `VARCHAR(24)` | `NOT NULL DEFAULT 'NONE', CHECK (reservation_channel IN ('NONE','PHONE_ONLY','API','EMAIL_VERIFIED'))` | |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `inventory`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `pharmacy_id` | `UUID` | `FK -> pharmacies.id NOT NULL` | |
| `medicine_id` | `UUID` | `FK -> medicines.id NOT NULL` | |
| `quantity` | `INTEGER` | `NOT NULL DEFAULT 0, CHECK (quantity >= 0)` | |
| `price` | `NUMERIC(10, 2)` | `NULL, CHECK (price >= 0)` | |
| `currency` | `CHAR(3)` | `NOT NULL DEFAULT 'INR'` | |
| `source` | `VARCHAR(24)` | `NOT NULL, CHECK (source IN ('VERIFIED_IMPORT','PLATFORM_UPDATE','PARTNER_API'))` | |
| `last_confirmed_at` | `TIMESTAMPTZ` | `NOT NULL` | Drives freshness label |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| *Unique* | `(pharmacy_id, medicine_id)` | | |

### `medicine_batches`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `inventory_id` | `UUID` | `FK -> inventory.id NOT NULL` | Index |
| `batch_no` | `VARCHAR(80)` | `NOT NULL` | |
| `expiry_date` | `DATE` | `NOT NULL` | |
| `quantity` | `INTEGER` | `NOT NULL, CHECK (quantity >= 0)` | |
| *Unique* | `(inventory_id, batch_no)` | | |

### `inventory_updates`
Append-only log of all inventory mutations/imports.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `inventory_id` | `UUID` | `FK -> inventory.id NOT NULL` | Index |
| `previous_quantity` | `INTEGER` | `NULL` | |
| `new_quantity` | `INTEGER` | `NOT NULL` | |
| `previous_price` | `NUMERIC(10, 2)` | `NULL` | |
| `new_price` | `NUMERIC(10, 2)` | `NULL` | |
| `source` | `VARCHAR(24)` | `NOT NULL` | |
| `import_reference` | `VARCHAR(160)` | `NULL` | Batch/file identifier |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `medicine_enquiries`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `patient_id` | `UUID` | `FK -> patients.id NOT NULL` | Index |
| `pharmacy_id` | `UUID` | `FK -> pharmacies.id NOT NULL` | Index |
| `medicine_id` | `UUID` | `FK -> medicines.id NOT NULL` | |
| `prescription_id` | `UUID` | `FK -> prescriptions.id NULL` | Required for regulated medicines |
| `quantity_requested` | `INTEGER` | `NOT NULL CHECK (quantity_requested > 0)` | |
| `status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'SENT', CHECK (status IN ('SENT','ACKNOWLEDGED','CONFIRMED_AVAILABLE','UNAVAILABLE','EXPIRED'))` | |
| `channel_used` | `VARCHAR(24)` | `NOT NULL` | |
| `notes` | `TEXT` | `NULL` | |
| `idempotency_key` | `VARCHAR(128)` | `NULL` | |
| `expires_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `reservations`
Created **only** when an external supported channel confirms availability.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `enquiry_id` | `UUID` | `FK -> medicine_enquiries.id NOT NULL, UNIQUE` | |
| `external_reference` | `VARCHAR(160)` | `NULL` | Partner/confirmation ref |
| `status` | `VARCHAR(24)` | `NOT NULL, CHECK (status IN ('CONFIRMED','PICKED_UP','CANCELLED','EXPIRED'))` | |
| `hold_until` | `TIMESTAMPTZ` | `NOT NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

---

## 9. Notifications, Audit & System Settings (Phases 2–9)

### `notifications`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `user_id` | `UUID` | `FK -> users.id NOT NULL` | Index `(user_id, read_at)` |
| `notification_type` | `VARCHAR(64)` | `NOT NULL` | |
| `title` | `VARCHAR(200)` | `NOT NULL` | |
| `body` | `TEXT` | `NOT NULL` | |
| `data` | `JSONB` | `NOT NULL DEFAULT '{}'` | |
| `read_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `notification_outbox`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `event_type` | `VARCHAR(64)` | `NOT NULL` | |
| `channel` | `VARCHAR(16)` | `NOT NULL, CHECK (channel IN ('IN_APP','EMAIL','SMS'))` | |
| `payload` | `JSONB` | `NOT NULL` | |
| `status` | `VARCHAR(16)` | `NOT NULL DEFAULT 'PENDING', CHECK (status IN ('PENDING','SENT','FAILED','DEAD'))` | Index `(status, next_attempt_at)` |
| `attempts` | `INTEGER` | `NOT NULL DEFAULT 0` | |
| `next_attempt_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `last_error` | `TEXT` | `NULL` | |
| `idempotency_key` | `VARCHAR(160)` | `NOT NULL, UNIQUE` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `sent_at` | `TIMESTAMPTZ` | `NULL` | |

### `notification_preferences`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `user_id` | `UUID` | `FK -> users.id NOT NULL, UNIQUE` | |
| `email_enabled` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `in_app_enabled` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `reminder_enabled` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### `reminder_dispatches`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `appointment_id` | `UUID` | `FK -> appointments.id NOT NULL` | |
| `offset_minutes` | `INTEGER` | `NOT NULL` | e.g., 1440, 120 |
| `dispatched_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| *Unique* | `(appointment_id, offset_minutes)` | | Guarantees once-only reminder delivery |

### `audit_logs`
Append-only security and domain event log.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `actor_user_id` | `UUID` | `FK -> users.id NULL` | NULL for anonymous/CLI |
| `actor_label` | `VARCHAR(120)` | `NULL` | e.g., `cli:verify-doctor` |
| `action` | `VARCHAR(80)` | `NOT NULL` | e.g., `AUTH_LOGIN_SUCCESS` |
| `resource_type` | `VARCHAR(64)` | `NOT NULL` | |
| `resource_id` | `UUID` | `NULL` | |
| `metadata` | `JSONB` | `NOT NULL DEFAULT '{}'` | |
| `ip_address` | `INET` | `NULL` | |
| `request_id` | `VARCHAR(64)` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Index `(created_at)` |

### `system_settings`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `key` | `VARCHAR(100)` | `PK` | See plan Section 6 keys |
| `value` | `JSONB` | `NOT NULL` | Typed JSON value |
| `description` | `TEXT` | `NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
