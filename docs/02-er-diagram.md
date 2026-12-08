# 02 — Entity-Relationship Diagram

This document defines the full relational model for **LOCDOCT** and **MedFind** across **42 tables** in PostgreSQL + PostGIS.

## Domain Boundaries

- **Identity & Access:** `users`, `user_sessions`, `email_verification_tokens`, `password_reset_tokens`
- **Patients:** `patients`, `patient_allergies`, `patient_emergency_contacts`
- **Doctors & Verification:** `doctors`, `doctor_qualifications`, `doctor_verification_documents`, `stored_files`
- **Chambers & Scheduling:** `chambers`, `chamber_schedules`, `chamber_breaks`, `doctor_leaves`, `appointment_slots`
- **Appointments:** `appointments`, `appointment_status_history`, `appointment_reschedule_requests`, `idempotency_keys`
- **Clinical & Prescriptions:** `consultations`, `diagnoses`, `prescriptions`, `prescription_items`, `prescription_versions`
- **Medical Records:** `medical_records`, `medical_files`, `medical_record_doctor_shares`, `medical_record_access_logs`
- **MedFind (No Pharmacy Accounts):** `medicine_categories`, `medicines`, `pharmacies`, `inventory`, `medicine_batches`, `inventory_updates`, `medicine_enquiries`, `reservations`
- **Notifications, Audit & Config:** `notifications`, `notification_outbox`, `notification_preferences`, `reminder_dispatches`, `audit_logs`, `system_settings`

> **Key Modelling Rules:**
> - `users` restricts `role` to `PATIENT | DOCTOR`.
> - `pharmacies` are listings only (no `user_id`, no login).
> - Doctor access to patient records is derived from `appointments` status (`CONFIRMED`, `COMPLETED`, `NO_SHOW`), never an unconstrained link.
> - `prescriptions` become immutable via `prescription_versions` snapshots upon `ISSUE`.

## Full Mermaid ER Diagram

```mermaid
erDiagram
    users ||--o| patients : "has profile"
    users ||--o| doctors : "has profile"
    users ||--o{ user_sessions : "authenticates via"
    users ||--o{ email_verification_tokens : "verifies via"
    users ||--o{ password_reset_tokens : "resets via"
    users ||--o{ notifications : "receives"
    users ||--o| notification_preferences : "configures"
    users ||--o{ audit_logs : "acts in"
    users ||--o{ idempotency_keys : "scopes"
    users ||--o{ stored_files : "uploads"

    patients ||--o{ patient_allergies : "declares"
    patients ||--o{ patient_emergency_contacts : "lists"
    patients ||--o{ appointments : "books"
    patients ||--o{ consultations : "attends"
    patients ||--o{ medical_records : "owns"
    patients ||--o{ medicine_enquiries : "submits"

    doctors ||--o{ doctor_qualifications : "holds"
    doctors ||--o{ doctor_verification_documents : "submits"
    doctors ||--o{ chambers : "operates"
    doctors ||--o{ doctor_leaves : "takes"
    doctors ||--o{ appointments : "receives"
    doctors ||--o{ consultations : "conducts"
    doctors ||--o{ medical_record_doctor_shares : "granted access"
    stored_files ||--o| doctors : "photo"
    stored_files ||--o| doctor_verification_documents : "stores"

    chambers ||--o{ chamber_schedules : "defines"
    chamber_schedules ||--o{ chamber_breaks : "excludes"
    chambers ||--o{ doctor_leaves : "optional scope"
    chambers ||--o{ appointment_slots : "materializes"
    chambers ||--o{ appointments : "hosts"

    appointment_slots ||--o| appointments : "reserved by"
    appointments ||--o{ appointment_status_history : "logs"
    appointments ||--o{ appointment_reschedule_requests : "requests"
    appointments ||--o| consultations : "results in"
    appointments ||--o{ reminder_dispatches : "dedupes"

    consultations ||--o{ diagnoses : "records"
    consultations ||--o{ prescriptions : "issues"
    prescriptions ||--o{ prescription_items : "contains"
    prescriptions ||--o{ prescription_versions : "snapshots"
    medicines ||--o{ prescription_items : "optional catalog link"
    prescriptions ||--o{ medicine_enquiries : "optional Rx link"

    medical_records ||--o{ medical_files : "attaches"
    medical_records ||--o{ medical_record_doctor_shares : "shared with"
    medical_records ||--o{ medical_record_access_logs : "audited by"
    medical_files ||--o{ medical_record_access_logs : "audited by"

    medicine_categories ||--o{ medicines : "categorizes"
    medicines ||--o{ inventory : "stocked as"
    pharmacies ||--o{ inventory : "carries"
    inventory ||--o{ medicine_batches : "tracks"
    inventory ||--o{ inventory_updates : "audits"
    pharmacies ||--o{ medicine_enquiries : "receives"
    medicines ||--o{ medicine_enquiries : "requested in"
    medicine_enquiries ||--o| reservations : "confirms into"
```
