# 04 — API Specification

Base prefix for domain routes: `/api/v1` (health probes live at `/health/live` and `/health/ready`).
All JSON responses use `application/json`.
All errors return:
```json
{
  "error": {
    "code": "MACHINE_READABLE_CODE",
    "message": "Human-readable description.",
    "request_id": "uuid"
  }
}
```
Paginated responses use `{ "items": [...], "page": 1, "limit": 20, "total": 42 }`.

---

## 1. Health Probes (Phase 1)

| Method | Path | Role | Request | Response | Errors |
|---|---|---|---|---|---|
| `GET` | `/health/live` | Public | — | `200 { status, app }` | — |
| `GET` | `/health/ready` | Public | — | `200 { status, app, checks: { db, redis } }` | `503 SERVICE_UNAVAILABLE` |

## 2. Authentication (Phase 2)

| Method | Path | Role | Request | Response | Errors |
|---|---|---|---|---|---|
| `POST` | `/api/v1/auth/register/patient` | Public | `{ email, phone, password, full_name }` | `201 { user, access_token }` (+ httpOnly refresh cookie) | `409 EMAIL_OR_PHONE_EXISTS`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED` |
| `POST` | `/api/v1/auth/register/doctor` | Public | `{ email, phone, password, full_name }` | `201 { user, access_token }` | `409`, `422`, `429` |
| `POST` | `/api/v1/auth/login` | Public | `{ email, password }` | `200 { user, access_token }` | `401 INVALID_CREDENTIALS`, `423 ACCOUNT_LOCKED`, `429` |
| `POST` | `/api/v1/auth/refresh` | Cookie/Token | Refresh cookie (CSRF header checked) | `200 { access_token }` | `401 INVALID_SESSION`, `401 TOKEN_REUSE_DETECTED` |
| `POST` | `/api/v1/auth/logout` | Any auth | — | `204` | `401` |
| `POST` | `/api/v1/auth/logout-all` | Any auth | — | `204` | `401` |
| `POST` | `/api/v1/auth/forgot-password` | Public | `{ email }` | `202 { message }` (always generic) | `429` |
| `POST` | `/api/v1/auth/reset-password` | Public | `{ token, new_password }` | `200 { message }` | `400 INVALID_OR_EXPIRED_TOKEN`, `422` |
| `POST` | `/api/v1/auth/verify-email` | Public | `{ token }` | `200 { message }` | `400 INVALID_OR_EXPIRED_TOKEN` |
| `POST` | `/api/v1/auth/verify-email/resend` | Any auth | — | `202 { message }` | `429` |
| `GET` | `/api/v1/auth/me` | Any auth | — | `200 { id, email, phone, role, email_verified_at }` | `401` |

## 3. Patient & Doctor Profiles (Phase 3)

| Method | Path | Role | Request | Response | Errors |
|---|---|---|---|---|---|
| `GET` | `/api/v1/patients/me` | `PATIENT` | — | `200 PatientProfile` | `401`, `403` |
| `PUT` | `/api/v1/patients/me` | `PATIENT` | `{ full_name, date_of_birth, gender, blood_group, address_line1, city, postal_code, medical_history_summary }` | `200 PatientProfile` | `403`, `422` |
| `PUT` | `/api/v1/patients/me/location` | `PATIENT` | `{ lat, lng }` | `200 { lat, lng }` | `403`, `422` |
| `GET/POST` | `/api/v1/patients/me/allergies` | `PATIENT` | `{ allergen, reaction, severity }` | `200/201` | `403`, `422` |
| `PUT/DELETE` | `/api/v1/patients/me/allergies/{id}` | `PATIENT` | `{ allergen, reaction, severity }` | `200/204` | `403`, `404` |
| `GET/POST` | `/api/v1/patients/me/emergency-contacts` | `PATIENT` | `{ name, relationship, phone }` | `200/201` | `403`, `422` |
| `PUT/DELETE` | `/api/v1/patients/me/emergency-contacts/{id}` | `PATIENT` | `{ name, relationship, phone }` | `200/204` | `403`, `404` |
| `GET/PUT` | `/api/v1/doctors/me` | `DOCTOR` | `{ full_name, specialization, registration_number, registration_council, experience_years, bio }` | `200 DoctorPrivateProfile` | `403`, `422` |
| `POST` | `/api/v1/doctors/me/photo` | `DOCTOR` | Multipart JPEG/PNG | `200 { photo_file_id }` | `413`, `415`, `422` |
| `GET/POST` | `/api/v1/doctors/me/qualifications` | `DOCTOR` | `{ degree, institution, completion_year }` | `200/201` | `403`, `422` |
| `PUT/DELETE` | `/api/v1/doctors/me/qualifications/{id}` | `DOCTOR` | `{ degree, institution, completion_year }` | `200/204` | `403`, `404` |
| `POST` | `/api/v1/doctors/me/documents` | `DOCTOR` | Multipart PDF/JPEG/PNG + `document_type` | `201 VerificationDocument` | `413`, `415`, `422` |
| `POST` | `/api/v1/doctors/me/submit-verification` | `DOCTOR` | — | `200 { verification_status: "PENDING" }` | `400 INCOMPLETE_PROFILE` |
| `GET` | `/api/v1/doctors/{id}` | Public | — | `200 DoctorPublicProfile` (never leaks private docs/notes) | `404` |

## 4. Chambers & Doctor Discovery (Phase 4)

| Method | Path | Role | Request | Response | Errors |
|---|---|---|---|---|---|
| `GET/POST` | `/api/v1/chambers` | `DOCTOR` | `{ name, address_line1, city, postal_code, lat, lng, phone, consultation_fee, currency, timezone, slot_duration_minutes, notes }` | `200/201 Chamber` | `403`, `422` |
| `GET/PUT/DELETE` | `/api/v1/chambers/{id}` | `DOCTOR` (own) | Chamber update payload | `200/204` | `403 NOT_OWNER`, `404` |
| `GET` | `/api/v1/doctors/search` | Public / `PATIENT` | Query: `lat, lng, radius_km, q, specialization, fee_min, fee_max, available_on, verified_only, sort, page, limit` | `200 Paginated<DoctorSearchResult>` | `422` |

## 5. Scheduling & Appointments (Phase 5)

| Method | Path | Role | Request | Response | Errors |
|---|---|---|---|---|---|
| `GET/POST` | `/api/v1/chambers/{id}/schedules` | `DOCTOR` (own) | `{ weekday, open_time, close_time, slot_duration_override_minutes }` | `200/201` | `403`, `422` |
| `PUT/DELETE` | `/api/v1/chambers/{id}/schedules/{schedule_id}` | `DOCTOR` (own) | Schedule payload | `200/204` | `403`, `404` |
| `POST/DELETE` | `/api/v1/chambers/{id}/schedules/{schedule_id}/breaks` | `DOCTOR` (own) | `{ start_time, end_time, label }` | `201/204` | `403`, `422` |
| `GET/POST/DELETE` | `/api/v1/doctors/me/leaves` | `DOCTOR` | `{ chamber_id?, start_date, end_date, reason }` | `200/201/204` | `403`, `422` |
| `POST` | `/api/v1/slots/{id}/close` & `/open` | `DOCTOR` (own) | — | `200 Slot` | `403`, `409 SLOT_BOOKED` |
| `GET` | `/api/v1/chambers/{id}/availability` | Public / `PATIENT` | Query: `from, to` | `200 { chamber_id, timezone, days: [...] }` | `404`, `422` |
| `POST` | `/api/v1/appointments` | `PATIENT` | Header: `Idempotency-Key`; Body: `{ chamber_id, slot_start, slot_end, reason }` | `201 Appointment` | `409 SLOT_TAKEN`, `409 IDEMPOTENCY_CONFLICT`, `422` |
| `GET` | `/api/v1/appointments` | `PATIENT` | Query: `status, page, limit` | `200 Paginated<Appointment>` | `403` |
| `GET` | `/api/v1/appointments/{id}` | `PATIENT` / `DOCTOR` (party) | — | `200 AppointmentDetail` | `403`, `404` |
| `POST` | `/api/v1/appointments/{id}/cancel` | `PATIENT` / `DOCTOR` (party) | `{ reason }` | `200 Appointment` | `409 INVALID_TRANSITION`, `422 CANCELLATION_WINDOW_PASSED` |
| `POST` | `/api/v1/appointments/{id}/reschedule-request` | `PATIENT` (own) | `{ proposed_slot_start, proposed_slot_end, reason }` | `201 RescheduleRequest` | `409` |
| `GET` | `/api/v1/doctor/appointments` | `DOCTOR` | Query: `status, date, chamber_id, page, limit` | `200 Paginated<Appointment>` | `403` |
| `POST` | `/api/v1/appointments/{id}/confirm` | `DOCTOR` (own) | — | `200 Appointment` | `403`, `409 INVALID_TRANSITION` |
| `POST` | `/api/v1/appointments/{id}/reject` | `DOCTOR` (own) | `{ reason }` | `200 Appointment` | `403`, `409` |
| `POST` | `/api/v1/appointments/{id}/complete` | `DOCTOR` (own) | — | `200 Appointment` | `403`, `409` |
| `POST` | `/api/v1/appointments/{id}/no-show` | `DOCTOR` (own) | — | `200 Appointment` | `403`, `409` |
| `POST` | `/api/v1/appointments/{id}/reschedule` | `DOCTOR` (own) | `{ new_slot_start, new_slot_end, reason }` | `200 Appointment` | `409 SLOT_TAKEN` |
| `GET` | `/api/v1/doctor/dashboard` | `DOCTOR` | — | `200 { today, pending, upcoming, counts, recent_activity }` (no earnings field) | `403` |

## 6. Consultations & Prescriptions (Phase 6)

| Method | Path | Role | Request | Response | Errors |
|---|---|---|---|---|---|
| `POST` | `/api/v1/appointments/{id}/consultation` | `DOCTOR` (own) | `{ chief_complaint, symptoms, observations, notes, follow_up_recommendation, follow_up_date, diagnoses }` | `201 Consultation` | `403`, `409 INVALID_APPOINTMENT_STATUS` |
| `PUT` | `/api/v1/consultations/{id}` | `DOCTOR` (own) | Consultation update | `200 Consultation` | `403`, `404` |
| `POST` | `/api/v1/consultations/{id}/prescriptions` | `DOCTOR` (own) | `{ items: [...] }` | `201 Prescription (DRAFT)` | `403`, `422` |
| `PUT` | `/api/v1/prescriptions/{id}` | `DOCTOR` (own) | `{ items: [...] }` | `200 Prescription` | `403`, `409 ALREADY_ISSUED` |
| `POST` | `/api/v1/prescriptions/{id}/issue` | `DOCTOR` (own) | — | `200 Prescription (v1 ISSUED)` | `403`, `409`, `422 EMPTY_ITEMS` |
| `POST` | `/api/v1/prescriptions/{id}/amend` | `DOCTOR` (own) | `{ reason, items: [...] }` | `200 Prescription (vN AMENDED)` | `403`, `409 NOT_ISSUED` |
| `GET` | `/api/v1/prescriptions/{id}/versions` | `PATIENT` / `DOCTOR` (party) | — | `200 PrescriptionVersion[]` | `403`, `404` |
| `GET` | `/api/v1/prescriptions` | `PATIENT` | Query: `page, limit` | `200 Paginated<Prescription>` | `403` |
| `GET` | `/api/v1/prescriptions/{id}` | `PATIENT` / `DOCTOR` (party) | — | `200 PrescriptionDetail` | `403`, `404` |
| `GET` | `/api/v1/prescriptions/{id}/pdf` | `PATIENT` / `DOCTOR` (party) | — | `200 application/pdf` | `403`, `404`, `409 NOT_ISSUED` |

## 7. Medical Records & Authorized File Streaming (Phase 7)

| Method | Path | Role | Request | Response | Errors |
|---|---|---|---|---|---|
| `POST` | `/api/v1/medical-records` | `PATIENT` | `{ record_type, title, description, is_private, recorded_at }` | `201 MedicalRecord` | `403`, `422` |
| `GET` | `/api/v1/medical-records` | `PATIENT` | Query: `record_type, page, limit` | `200 Paginated<MedicalRecord>` | `403` |
| `POST` | `/api/v1/medical-records/{id}/files` | `PATIENT` (own) | Multipart PDF/JPEG/PNG | `201 MedicalFile` | `403`, `413`, `415` |
| `DELETE` | `/api/v1/medical-records/{id}` | `PATIENT` (own) | — | `204` | `403`, `404` |
| `GET` | `/api/v1/medical-records/{id}/access-logs` | `PATIENT` (own) | — | `200 AccessLog[]` | `403`, `404` |
| `GET` | `/api/v1/files/{id}/download` | `PATIENT` / `DOCTOR` (policy) | — | `200 binary stream` (`Content-Disposition: attachment`) | `403`, `404`, `500 AUDIT_LOG_FAILED` |
| `GET` | `/api/v1/doctor/patients` | `DOCTOR` | Query: `page, limit` | `200 Paginated<DoctorPatientSummary>` | `403` |
| `GET` | `/api/v1/doctor/patients/{id}/summary` | `DOCTOR` (relationship) | — | `200 PatientClinicalSummary` | `403 NO_PATIENT_RELATIONSHIP` |
| `GET` | `/api/v1/doctor/patients/{id}/records` | `DOCTOR` (relationship) | — | `200 MedicalRecord[]` | `403 NO_PATIENT_RELATIONSHIP` |

## 8. MedFind (Phase 8)

| Method | Path | Role | Request | Response | Errors |
|---|---|---|---|---|---|
| `GET` | `/api/v1/medfind/medicines/search` | Public | Query: `q, strength, form, category, page, limit` | `200 Paginated<Medicine>` | `422` |
| `GET` | `/api/v1/medfind/pharmacies/nearby` | Public | Query: `lat, lng, radius_km, medicine_id, sort` | `200 Paginated<PharmacyAvailability>` | `422` |
| `GET` | `/api/v1/medfind/medicines/{id}/availability` | Public | Query: `lat, lng, radius_km` | `200 AvailabilityComparison` (with freshness labels) | `404` |
| `POST` | `/api/v1/medfind/enquiries` | `PATIENT` | Header: `Idempotency-Key`; Body: `{ pharmacy_id, medicine_id, quantity_requested, prescription_id?, notes? }` | `201 MedicineEnquiry` | `422 NO_SUPPORTED_CHANNEL`, `422 PRESCRIPTION_REQUIRED` |
| `GET` | `/api/v1/medfind/enquiries` | `PATIENT` | Query: `page, limit` | `200 Paginated<MedicineEnquiry>` | `403` |
| `GET` | `/api/v1/medfind/enquiries/{id}` | `PATIENT` (own) | — | `200 MedicineEnquiryDetail` | `403`, `404` |

## 9. Notifications (Phase 9)

| Method | Path | Role | Request | Response | Errors |
|---|---|---|---|---|---|
| `GET` | `/api/v1/notifications` | Any auth | Query: `unread_only, page, limit` | `200 Paginated<Notification>` | `401` |
| `GET` | `/api/v1/notifications/unread-count` | Any auth | — | `200 { count }` | `401` |
| `POST` | `/api/v1/notifications/{id}/read` | Any auth (own) | — | `200 Notification` | `403`, `404` |
| `POST` | `/api/v1/notifications/read-all` | Any auth | — | `200 { updated }` | `401` |
