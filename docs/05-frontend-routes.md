# 05 — Frontend Routes, Layouts & Guards

The React SPA separates public, patient, and doctor experiences via thin layout wrappers and route guards. All pages delegate API access to `services/` and `hooks/` so future UI restyling (Phase 11) never touches business logic.

## 1. Layouts

| Layout | Used By | Purpose |
|---|---|---|
| `PublicLayout` | Unauthenticated & shared discovery routes | Top navigation (Home, Find Doctors, MedFind, System Status, Login/Register) |
| `PatientLayout` | Authenticated `PATIENT` routes | Patient navigation (Dashboard/Search, Appointments, Prescriptions, Medical Records, MedFind Enquiries, Notifications, Profile) |
| `DoctorLayout` | Authenticated `DOCTOR` routes | Doctor navigation (Dashboard, Appointments, Chambers & Schedules, Patients, Verification Banner, Notifications, Profile) |

## 2. Route Guards

- `ProtectedRoute`: Checks authenticated session state; redirects unauthenticated visitors to `/login?next=<path>`.
- `RoleRoute({ allowedRole })`: Checks `user.role === allowedRole`; redirects `PATIENT` away from `/doctor/*` (to `/patient/dashboard`) and `DOCTOR` away from `/patient/*` (to `/doctor/dashboard`). Backend still enforces every request independently.

## 3. Route Map

### Public Routes (`PublicLayout`)
| Path | Component | Notes |
|---|---|---|
| `/` | `HomePage` | Landing page + entry points for Patient, Doctor, MedFind |
| `/status` | `SystemStatusPage` | Phase 1 live `/health/ready` connectivity check |
| `/doctors` | `DoctorSearchPage` | Geo-search + filters (Phase 4) |
| `/doctors/:id` | `DoctorPublicProfilePage` | Public profile, qualifications, chambers, availability (Phases 3–5) |
| `/medfind` | `MedFindSearchPage` | Medicine & pharmacy discovery with freshness labels (Phase 8) |
| `/login` | `LoginPage` | Redirects to role dashboard after login |
| `/register/patient` | `RegisterPatientPage` | Patient registration |
| `/register/doctor` | `RegisterDoctorPage` | Doctor account creation (step 1) |
| `/forgot-password` | `ForgotPasswordPage` | Generic confirmation (no enumeration) |
| `/reset-password` | `ResetPasswordPage` | Token from query param |
| `/verify-email` | `VerifyEmailPage` | Token verification |

### Patient Routes (`ProtectedRoute` + `RoleRoute('PATIENT')` + `PatientLayout`)
| Path | Component | Phase |
|---|---|---|
| `/patient/dashboard` | `PatientDashboardPage` | Phase 2/5 |
| `/patient/book/:chamberId` | `BookAppointmentPage` | Phase 5 |
| `/patient/appointments` | `PatientAppointmentsPage` | Phase 5 |
| `/patient/prescriptions` | `PatientPrescriptionsPage` | Phase 6 |
| `/patient/prescriptions/:id` | `PatientPrescriptionDetailPage` | Phase 6 (includes "Find these medicines" MedFind handoff) |
| `/patient/records` | `PatientRecordsPage` | Phase 7 (includes upload + access log drawer) |
| `/patient/enquiries` | `PatientEnquiriesPage` | Phase 8 |
| `/patient/notifications` | `NotificationsPage` | Phase 9 |
| `/patient/profile` | `PatientProfilePage` | Phase 3 (allergies, emergency contacts, location) |

### Doctor Routes (`ProtectedRoute` + `RoleRoute('DOCTOR')` + `DoctorLayout`)
| Path | Component | Phase |
|---|---|---|
| `/doctor/dashboard` | `DoctorDashboardPage` | Phase 5 (no fake earnings widget) |
| `/doctor/onboarding` | `DoctorOnboardingPage` | Phase 3 (profile, qualifications, docs, submit verification) |
| `/doctor/chambers` | `DoctorChambersPage` | Phase 4 |
| `/doctor/chambers/:id/schedule` | `ChamberSchedulePage` | Phase 5 (weekly hours, breaks, slot open/close) |
| `/doctor/leaves` | `DoctorLeavesPage` | Phase 5 |
| `/doctor/appointments` | `DoctorAppointmentsPage` | Phase 5 (confirm/reject/reschedule/complete/no-show) |
| `/doctor/appointments/:id/consult` | `ConsultationWorkspacePage` | Phase 6 (consultation + prescription builder + version history) |
| `/doctor/patients` | `DoctorPatientsPage` | Phase 7 |
| `/doctor/patients/:id` | `DoctorPatientSummaryPage` | Phase 7 |
| `/doctor/notifications` | `NotificationsPage` | Phase 9 |
| `/doctor/profile` | `DoctorProfilePage` | Phase 3 |

### Fallback
- `*` -> `NotFoundPage` (wrapped inside `ErrorBoundary` at app root).
