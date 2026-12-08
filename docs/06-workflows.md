# 06 — Core Workflows (Sequence Diagrams)

## 1. Appointment Booking (Idempotent + Exclusion-Guarded + Outbox)

```mermaid
sequenceDiagram
    actor Patient
    participant FE as React SPA
    participant API as FastAPI Appointments
    participant DB as PostgreSQL + PostGIS
    participant Worker as ARQ Worker

    Patient->>FE: Select chamber, date, slot + click Book
    FE->>API: POST /api/v1/appointments (Idempotency-Key)
    API->>DB: BEGIN TRANSACTION
    API->>DB: Check idempotency_keys (user_id, endpoint, key)
    alt Replay with matching payload
        DB-->>API: Cached response
        API-->>FE: Return cached 201 Appointment
    else New request
        API->>DB: Validate slot against schedule, breaks, leaves, system_settings
        API->>DB: INSERT appointments (PENDING) [GiST exclusion constraint]
        alt Slot conflict (ExclusionViolation)
            DB-->>API: 23P01 ExclusionViolation
            API->>DB: ROLLBACK
            API-->>FE: 409 { error: { code: "SLOT_TAKEN" } }
        else Slot free
            API->>DB: INSERT appointment_status_history (NULL -> PENDING)
            API->>DB: INSERT notification_outbox (AppointmentRequested)
            API->>DB: INSERT idempotency_keys
            API->>DB: COMMIT
            API-->>FE: 201 Appointment (PENDING)
        end
    end

    Worker->>DB: SELECT ... FROM notification_outbox FOR UPDATE SKIP LOCKED
    Worker->>DB: Create IN_APP notification + send Email via SMTP
    alt SMTP down
        Worker->>DB: Increment attempts, schedule exponential backoff
        Note over DB: Booking remains committed!
    else Delivered
        Worker->>DB: Mark outbox row SENT
    end
```

---

## 2. Consultation to Versioned Prescription & PDF

```mermaid
sequenceDiagram
    actor Doctor
    actor Patient
    participant API as FastAPI Clinical
    participant DB as PostgreSQL
    participant PDF as PDF Renderer

    Doctor->>API: POST /api/v1/appointments/{id}/consultation
    API->>DB: Verify appointment belongs to doctor & status in (CONFIRMED, COMPLETED)
    API->>DB: INSERT consultations + diagnoses
    API-->>Doctor: 201 Consultation

    Doctor->>API: POST /api/v1/consultations/{id}/prescriptions
    API->>DB: INSERT prescriptions (DRAFT, version=0) + prescription_items
    API-->>Doctor: 201 Prescription (DRAFT)

    Doctor->>API: POST /api/v1/prescriptions/{id}/issue
    API->>DB: BEGIN -> Update status=ISSUED, version=1, issued_at=now()
    API->>DB: INSERT prescription_versions (version=1, full JSONB snapshot)
    API->>DB: INSERT notification_outbox (PrescriptionIssued)
    API->>DB: COMMIT
    API-->>Doctor: 200 Prescription (ISSUED v1)

    Note over Doctor,DB: Later correction cannot overwrite v1
    Doctor->>API: POST /api/v1/prescriptions/{id}/amend { reason, items }
    API->>DB: BEGIN -> Update status=AMENDED, version=2, replace working items
    API->>DB: INSERT prescription_versions (version=2, full JSONB snapshot, reason)
    API->>DB: COMMIT

    Patient->>API: GET /api/v1/prescriptions/{id}/pdf
    API->>DB: Verify patient owns prescription + load latest version snapshot
    API->>PDF: Render server-side PDF (with verification status badge & version)
    PDF-->>Patient: 200 application/pdf
```

---

## 3. MedFind Honest Medicine Discovery & Enquiry

```mermaid
sequenceDiagram
    actor Patient
    participant API as FastAPI MedFind
    participant DB as PostgreSQL + PostGIS

    Patient->>API: GET /api/v1/medfind/medicines/search?q=amoxicillin
    API->>DB: Trigram + FTS query on medicines
    API-->>Patient: Matching medicines (no auto-substitution)

    Patient->>API: GET /api/v1/medfind/medicines/{id}/availability?lat&lng
    API->>DB: ST_DWithin + ST_Distance on pharmacies + inventory
    API->>API: Classify freshness: RECENTLY_CONFIRMED | STALE | UNAVAILABLE | UNKNOWN
    API-->>Patient: Sorted pharmacies with last_confirmed_at timestamps

    Patient->>API: POST /api/v1/medfind/enquiries
    API->>DB: Load pharmacy + medicine
    alt pharmacy.reservation_channel == 'NONE'
        API-->>Patient: 422 NO_SUPPORTED_CHANNEL + pharmacy phone/address
    else Regulated medicine without prescription_id
        API-->>Patient: 422 PRESCRIPTION_REQUIRED
    else Supported channel
        API->>DB: INSERT medicine_enquiries (status=SENT) + outbox dispatch
        API-->>Patient: 201 MedicineEnquiry (SENT)
    end
```

---

## 4. Doctor Verification (Without Admin Role)

```mermaid
sequenceDiagram
    actor Doctor
    participant API as FastAPI Doctors
    participant Storage as Private Storage
    participant DB as PostgreSQL
    actor Operator as Platform Operator (CLI)

    Doctor->>API: POST /api/v1/doctors/me/documents (PDF/JPEG/PNG)
    API->>API: Validate MIME via magic bytes + size cap
    API->>Storage: Write randomized key (private)
    API->>DB: INSERT stored_files + doctor_verification_documents
    Doctor->>API: POST /api/v1/doctors/me/submit-verification
    API->>DB: UPDATE doctors SET verification_status='PENDING'

    Operator->>DB: python -m app.cli verify-doctor <doctor_id> --approve --notes "..."
    DB->>DB: ManualOffPlatformProvider sets verification_status='VERIFIED', verified_at=now()
    DB->>DB: INSERT audit_logs (actor_label='cli:verify-doctor')
```
