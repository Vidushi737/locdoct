export type UserRole = "PATIENT" | "DOCTOR";

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    request_id?: string;
    details?: unknown;
  };
}

export interface NormalizedApiError {
  status: number;
  code: string;
  message: string;
  requestId?: string;
}

export interface HealthReadyResponse {
  status: "ok" | "degraded";
  app: string;
  checks: {
    db: string;
    redis: string;
  };
  request_id?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  phone: string;
  role: UserRole;
  is_active: boolean;
  email_verified_at: string | null;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: AuthUser;
}

export interface MessageResponse {
  message: string;
}

export type AllergySeverity = "MILD" | "MODERATE" | "SEVERE";

export interface Allergy {
  id: string;
  allergen: string;
  reaction: string | null;
  severity: AllergySeverity | null;
  created_at: string;
}

export interface EmergencyContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  created_at: string;
}

export interface PatientProfile {
  id: string;
  user_id: string;
  full_name: string;
  date_of_birth: string | null;
  gender: string | null;
  blood_group: string | null;
  address_line1: string | null;
  city: string | null;
  postal_code: string | null;
  lat: number | null;
  lng: number | null;
  medical_history_summary: string | null;
  allergies: Allergy[];
  emergency_contacts: EmergencyContact[];
  created_at: string;
  updated_at: string;
}

export type VerificationStatus = "UNSUBMITTED" | "PENDING" | "VERIFIED" | "REJECTED";
export type DocumentType = "MEDICAL_REGISTRATION" | "DEGREE_CERTIFICATE" | "GOVT_ID";

export interface DoctorQualification {
  id: string;
  degree: string;
  institution: string;
  completion_year: number | null;
  created_at: string;
}

export interface VerificationDocument {
  id: string;
  file_id: string;
  document_type: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  submitted_at: string;
}

export interface DoctorPrivateProfile {
  id: string;
  user_id: string;
  full_name: string;
  specialization: string;
  registration_number: string | null;
  registration_council: string | null;
  experience_years: number;
  bio: string | null;
  photo_file_id: string | null;
  photo_url: string | null;
  verification_status: VerificationStatus;
  is_verified: boolean;
  verified_at: string | null;
  verification_notes: string | null;
  auto_confirm_appointments?: boolean;
  pending_expiry_minutes?: number;
  qualifications: DoctorQualification[];
  verification_documents: VerificationDocument[];
  created_at: string;
  updated_at: string;
}

export interface ChamberPublic {
  id: string;
  name: string;
  address_line1: string;
  address_line2: string | null;
  city: string;
  postal_code: string;
  formatted_address?: string | null;
  locality?: string | null;
  state?: string | null;
  country?: string | null;
  osm_place_id?: string | null;
  lat: number | null;
  lng: number | null;
  phone: string;
  consultation_fee: string;
  currency: string;
  timezone: string;
  slot_duration_minutes: number;
  notes: string | null;
  is_active: boolean;
}

export interface Chamber extends ChamberPublic {
  doctor_id: string;
  created_at: string;
  updated_at: string;
}

export interface ChamberSearchItem extends ChamberPublic {
  distance_km: number | null;
}

export interface DoctorPublicProfile {
  id: string;
  full_name: string;
  specialization: string;
  registration_council: string | null;
  experience_years: number;
  bio: string | null;
  photo_url: string | null;
  verification_status: VerificationStatus;
  is_verified: boolean;
  qualifications: DoctorQualification[];
  chambers: ChamberPublic[];
}

export interface DoctorSearchItem {
  id: string;
  full_name: string;
  specialization: string;
  experience_years: number;
  photo_url: string | null;
  verification_status: VerificationStatus;
  is_verified: boolean;
  min_fee: string;
  max_fee: string;
  currency: string;
  distance_km: number | null;
  qualifications?: string[];
  today_slots_count?: number;
  today_next_slot?: string | null;
  next_available_slot: string | null;
  chambers: ChamberSearchItem[];
}

export interface PaginatedDoctorSearch {
  items: DoctorSearchItem[];
  page: number;
  limit: number;
  total: number;
}

export interface DoctorSearchParams {
  lat?: number;
  lng?: number;
  radius_km?: number;
  q?: string;
  city?: string;
  pincode?: string;
  area?: string;
  specialization?: string;
  fee_min?: number;
  fee_max?: number;
  available_on?: string;
  consultation_day?: number;
  availability_window?: "today" | "tomorrow" | "week";
  time_of_day?: "morning" | "afternoon" | "evening";
  available_only?: boolean;
  verified_only?: boolean;
  sort?: "distance" | "availability" | "name" | "fee" | "experience";
  page?: number;
  limit?: number;
}

export interface ExternalClinicItem {
  osm_id: string;
  name: string;
  category: string;
  specialty: string | null;
  address: string | null;
  phone: string | null;
  opening_hours: string | null;
  lat: number;
  lng: number;
  distance_km: number | null;
  registered: boolean;
  notice: string;
}

export interface ExternalClinicsResponse {
  items: ExternalClinicItem[];
  source: string;
  cached: boolean;
  degraded: boolean;
  attribution: string;
}

export interface LocationSuggestion {
  osm_place_id: string | null;
  label: string;
  formatted_address: string;
  name: string | null;
  street: string | null;
  locality: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string | null;
  lat: number;
  lng: number;
}

export interface LocationSearchResponse {
  items: LocationSuggestion[];
  source: string;
  cached: boolean;
  degraded: boolean;
  attribution: string;
}

export interface ReverseGeocodeResponse {
  place: LocationSuggestion | null;
  lat: number;
  lng: number;
  source: string;
  cached: boolean;
  degraded: boolean;
  attribution: string;
}

export interface VerificationStatusResponse {
  doctor_id: string;
  verification_status: VerificationStatus;
  is_verified: boolean;
  verified_at: string | null;
  verification_notes: string | null;
}

export interface ChamberBreak {
  id: string;
  schedule_id: string;
  start_time: string;
  end_time: string;
  label: string | null;
}

export interface ChamberSchedule {
  id: string;
  chamber_id: string;
  weekday: number;
  open_time: string;
  close_time: string;
  slot_duration_override_minutes: number | null;
  is_active: boolean;
  created_at: string;
  breaks: ChamberBreak[];
}

export interface DoctorLeave {
  id: string;
  doctor_id: string;
  chamber_id: string | null;
  start_date: string;
  end_date: string;
  reason: string | null;
  created_at: string;
}

export interface SlotRecord {
  id: string;
  chamber_id: string;
  slot_start: string;
  slot_end: string;
  status: "OPEN" | "CLOSED" | "BOOKED";
  updated_at: string;
}

export interface AvailabilitySlot {
  slot_id: string | null;
  slot_start: string;
  slot_end: string;
  local_start: string;
  local_end: string;
  status: "AVAILABLE" | "CLOSED" | "BOOKED";
}

export interface AvailabilityDay {
  date: string;
  weekday: number;
  is_on_leave: boolean;
  slots: AvailabilitySlot[];
}

export interface ChamberAvailability {
  chamber_id: string;
  timezone: string;
  slot_duration_minutes: number;
  days: AvailabilityDay[];
}

export interface DateOverrideBreakInput {
  start_time: string;
  end_time: string;
  label?: string | null;
}

export interface DateOverrideRecord {
  id: string;
  chamber_id: string;
  override_date: string;
  is_available: boolean;
  open_time: string | null;
  close_time: string | null;
  slot_duration_override_minutes: number | null;
  breaks: DateOverrideBreakInput[];
  reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface DailyScheduleEntry {
  slot_start: string;
  slot_end: string;
  local_start: string;
  local_end: string;
  chamber_id: string;
  chamber_name: string;
  entry_status:
    | "AVAILABLE"
    | "CLOSED"
    | "PENDING"
    | "CONFIRMED"
    | "COMPLETED"
    | "CANCELLED"
    | "REJECTED"
    | "NO_SHOW";
  appointment: Appointment | null;
}

export interface DailyScheduleSummary {
  date: string;
  total_appointments: number;
  confirmed_count: number;
  pending_count: number;
  completed_count: number;
  cancelled_count: number;
  available_slots_count: number;
}

export interface DailyScheduleResponse {
  date: string;
  doctor_name: string;
  chamber_id: string | null;
  summary: DailyScheduleSummary;
  entries: DailyScheduleEntry[];
}

export type AppointmentStatus =
  | "PENDING"
  | "CONFIRMED"
  | "REJECTED"
  | "CANCELLED"
  | "COMPLETED"
  | "NO_SHOW";

export type RescheduleRequestStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

export interface AppointmentStatusHistoryItem {
  id: string;
  from_status: string | null;
  to_status: string;
  from_slot_start: string | null;
  from_slot_end: string | null;
  to_slot_start: string | null;
  to_slot_end: string | null;
  actor_user_id: string;
  reason: string | null;
  created_at: string;
}

export interface RescheduleRequestItem {
  id: string;
  appointment_id: string;
  requested_by_user_id: string;
  proposed_slot_start: string;
  proposed_slot_end: string;
  status: RescheduleRequestStatus;
  reason: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface Appointment {
  id: string;
  patient_id: string;
  doctor_id: string;
  chamber_id: string;
  slot_id: string | null;
  slot_start: string;
  slot_end: string;
  status: AppointmentStatus;
  reason: string | null;
  cancellation_reason: string | null;
  doctor_notes?: string | null;
  expires_at?: string | null;
  chamber_name: string;
  chamber_city: string;
  chamber_timezone: string;
  doctor_name: string;
  doctor_specialization: string;
  patient_name: string;
  created_at: string;
  updated_at: string;
}

export interface AppointmentDetail extends Appointment {
  history: AppointmentStatusHistoryItem[];
  reschedule_requests: RescheduleRequestItem[];
}

export interface PaginatedAppointments {
  items: Appointment[];
  page: number;
  limit: number;
  total: number;
}

export interface DoctorDashboardCounts {
  today_count: number;
  pending_count: number;
  upcoming_count: number;
  total_completed: number;
  total_patients: number;
}

export interface DoctorDashboardActivity {
  id: string;
  appointment_id: string;
  from_status: string | null;
  to_status: string;
  patient_name: string;
  chamber_name: string;
  reason: string | null;
  created_at: string;
}

export interface DoctorDashboard {
  today: Appointment[];
  pending: Appointment[];
  upcoming: Appointment[];
  counts: DoctorDashboardCounts;
  recent_activity: DoctorDashboardActivity[];
}

export type DiagnosisType = "PRIMARY" | "SECONDARY" | "PROVISIONAL" | "DIFFERENTIAL";

export interface DiagnosisItem {
  id?: string;
  consultation_id?: string;
  description: string;
  icd10_code: string | null;
  diagnosis_type: DiagnosisType;
  created_at?: string;
}

export interface Consultation {
  id: string;
  appointment_id: string;
  doctor_id: string;
  patient_id: string;
  chief_complaint: string;
  symptoms: string | null;
  observations: string | null;
  notes: string | null;
  follow_up_recommendation: string | null;
  follow_up_date: string | null;
  consulted_at: string;
  created_at: string;
  updated_at: string;
  diagnoses: DiagnosisItem[];
}

export type PrescriptionStatus = "DRAFT" | "ISSUED" | "AMENDED" | "CANCELLED";
export type FoodInstruction =
  | "BEFORE_FOOD"
  | "AFTER_FOOD"
  | "WITH_FOOD"
  | "ANYTIME"
  | "EMPTY_STOMACH";

export interface PrescriptionItemInput {
  medicine_id?: string | null;
  medicine_name: string;
  generic_name?: string | null;
  strength?: string | null;
  dosage_form?: string | null;
  dosage: string;
  frequency: string;
  duration: string;
  food_instruction?: FoodInstruction | null;
  instructions?: string | null;
}

export interface PrescriptionItem extends PrescriptionItemInput {
  id: string;
  prescription_id: string;
  sort_order: number;
}

export interface Prescription {
  id: string;
  consultation_id: string;
  doctor_id: string;
  patient_id: string;
  doctor_name: string | null;
  doctor_specialization: string | null;
  doctor_verification_status: string | null;
  patient_name: string | null;
  number: string;
  status: PrescriptionStatus;
  version: number;
  issued_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  items: PrescriptionItem[];
}

export interface PrescriptionVersion {
  id: string;
  prescription_id: string;
  version: number;
  snapshot: Record<string, unknown>;
  created_by_user_id: string;
  reason: string | null;
  created_at: string;
}

export type MedicalRecordType =
  | "LAB_REPORT"
  | "PRESCRIPTION"
  | "IMAGING"
  | "DISCHARGE_SUMMARY"
  | "CLINICAL_NOTE"
  | "OTHER";

export interface MedicalFile {
  id: string;
  record_id: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  uploaded_by_user_id: string;
  created_at: string;
  download_url: string;
}

export interface MedicalRecord {
  id: string;
  patient_id: string;
  record_type: MedicalRecordType;
  title: string;
  description: string | null;
  recorded_by_user_id: string;
  source: "PATIENT_UPLOAD" | "CONSULTATION";
  is_private: boolean;
  shared_with_doctor_ids: string[];
  created_at: string;
  updated_at: string;
  files: MedicalFile[];
}

export interface MedicalRecordAccessLog {
  id: string;
  record_id: string;
  record_title: string | null;
  file_id: string | null;
  accessor_user_id: string;
  accessor_email: string | null;
  accessor_role: string | null;
  action: "VIEW" | "DOWNLOAD" | "UPLOAD" | "DELETE";
  ip_address: string | null;
  accessed_at: string;
}

export interface DoctorPatientListItem {
  patient_id: string;
  full_name: string;
  gender: string | null;
  blood_group: string | null;
  last_appointment_at: string | null;
}

export interface DoctorPatientSummary {
  patient_id: string;
  full_name: string;
  date_of_birth: string | null;
  gender: string | null;
  blood_group: string | null;
  medical_history_summary: string | null;
  allergies: Array<{ allergen: string; reaction: string | null; severity: string | null }>;
  consultation_count: number;
  prescription_count: number;
  accessible_records: MedicalRecord[];
}

export type FreshnessLabel = "RECENTLY_CONFIRMED" | "STALE" | "UNAVAILABLE" | "UNKNOWN";

export interface Medicine {
  id: string;
  category_id: string | null;
  brand_name: string;
  generic_name: string;
  strength: string | null;
  dosage_form: string | null;
  manufacturer: string | null;
  requires_prescription: boolean;
  schedule_class: string | null;
}

export interface PharmacySummary {
  id: string;
  name: string;
  address: string;
  city: string | null;
  lat: number;
  lng: number;
  phone: string | null;
  hours: Record<string, string>;
  verification_status: string;
  reservation_channel: "NONE" | "PHONE_ONLY" | "API" | "EMAIL_VERIFIED";
  distance_km: number | null;
}

export interface MedicineAvailabilityRow {
  pharmacy: PharmacySummary;
  medicine_id: string;
  freshness: FreshnessLabel;
  quantity: number | null;
  price: string | null;
  source: string | null;
  last_confirmed_at: string | null;
  freshness_notice: string;
}

export interface SameGenericOption {
  id: string;
  brand_name: string;
  generic_name: string;
  strength: string | null;
  dosage_form: string | null;
  requires_prescription: boolean;
  informational_note: string;
}

export interface MedicineAvailabilityResponse {
  medicine: Medicine;
  availability: MedicineAvailabilityRow[];
  same_generic_options: SameGenericOption[];
}

export interface MedicineEnquiry {
  id: string;
  patient_id: string;
  pharmacy_id: string;
  pharmacy_name: string | null;
  pharmacy_phone: string | null;
  medicine_id: string;
  medicine_name: string | null;
  prescription_id: string | null;
  requested_quantity: number;
  status: "SENT" | "ACKNOWLEDGED" | "CONFIRMED_AVAILABLE" | "UNAVAILABLE" | "EXPIRED";
  notes: string | null;
  has_reservation: boolean;
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  event_type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}
