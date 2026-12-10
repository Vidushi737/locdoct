import type { DoctorProfileFormValues, QualificationFormValues } from "../schemas/profileSchema";
import type {
  DoctorPrivateProfile,
  DoctorPublicProfile,
  DoctorQualification,
  DoctorSearchParams,
  DocumentType,
  PaginatedDoctorSearch,
  VerificationDocument,
  VerificationStatusResponse,
} from "../types/api";
import { apiClient } from "./apiClient";

export async function fetchMyDoctorProfile(): Promise<DoctorPrivateProfile> {
  const response = await apiClient.get<DoctorPrivateProfile>("/api/v1/doctors/me");
  return response.data;
}

export async function updateMyDoctorProfile(
  payload: DoctorProfileFormValues,
): Promise<DoctorPrivateProfile> {
  const normalized = {
    full_name: payload.full_name,
    specialization: payload.specialization,
    registration_number: payload.registration_number || null,
    registration_council: payload.registration_council || null,
    experience_years: payload.experience_years,
    bio: payload.bio || null,
  };
  const response = await apiClient.put<DoctorPrivateProfile>("/api/v1/doctors/me", normalized);
  return response.data;
}

export async function updateMyBookingSettings(payload: {
  auto_confirm_appointments: boolean;
  pending_expiry_minutes: number;
}): Promise<DoctorPrivateProfile> {
  const response = await apiClient.put<DoctorPrivateProfile>(
    "/api/v1/doctors/me/booking-settings",
    payload,
  );
  return response.data;
}

export async function uploadDoctorPhoto(file: File): Promise<DoctorPrivateProfile> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await apiClient.post<DoctorPrivateProfile>("/api/v1/doctors/me/photo", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
}

export async function addDoctorQualification(
  payload: QualificationFormValues,
): Promise<DoctorQualification> {
  const completionYear = Number.isNaN(payload.completion_year) ? null : payload.completion_year ?? null;
  const response = await apiClient.post<DoctorQualification>(
    "/api/v1/doctors/me/qualifications",
    {
      degree: payload.degree,
      institution: payload.institution,
      completion_year: completionYear,
    },
  );
  return response.data;
}

export async function deleteDoctorQualification(qualificationId: string): Promise<void> {
  await apiClient.delete(`/api/v1/doctors/me/qualifications/${qualificationId}`);
}

export async function uploadVerificationDocument(
  documentType: DocumentType,
  file: File,
): Promise<VerificationDocument> {
  const formData = new FormData();
  formData.append("document_type", documentType);
  formData.append("file", file);
  const response = await apiClient.post<VerificationDocument>(
    "/api/v1/doctors/me/documents",
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" },
    },
  );
  return response.data;
}

export async function submitDoctorVerification(): Promise<VerificationStatusResponse> {
  const response = await apiClient.post<VerificationStatusResponse>(
    "/api/v1/doctors/me/submit-verification",
  );
  return response.data;
}

export async function fetchPublicDoctorProfile(doctorId: string): Promise<DoctorPublicProfile> {
  const response = await apiClient.get<DoctorPublicProfile>(`/api/v1/doctors/${doctorId}`);
  return response.data;
}

export async function searchDoctors(params: DoctorSearchParams): Promise<PaginatedDoctorSearch> {
  const cleanParams: Record<string, string | number | boolean> = {};
  if (params.lat !== undefined && params.lng !== undefined) {
    cleanParams.lat = params.lat;
    cleanParams.lng = params.lng;
  }
  if (params.radius_km !== undefined) cleanParams.radius_km = params.radius_km;
  if (params.q && params.q.trim()) cleanParams.q = params.q.trim();
  if (params.city && params.city.trim()) cleanParams.city = params.city.trim();
  if (params.pincode && params.pincode.trim()) cleanParams.pincode = params.pincode.trim();
  if (params.area && params.area.trim()) cleanParams.area = params.area.trim();
  if (params.specialization && params.specialization.trim()) {
    cleanParams.specialization = params.specialization.trim();
  }
  if (params.fee_min !== undefined) cleanParams.fee_min = params.fee_min;
  if (params.fee_max !== undefined) cleanParams.fee_max = params.fee_max;
  if (params.available_on) cleanParams.available_on = params.available_on;
  if (params.consultation_day !== undefined) cleanParams.consultation_day = params.consultation_day;
  if (params.availability_window) cleanParams.availability_window = params.availability_window;
  if (params.time_of_day) cleanParams.time_of_day = params.time_of_day;
  if (params.available_only !== undefined) cleanParams.available_only = params.available_only;
  if (params.verified_only !== undefined) cleanParams.verified_only = params.verified_only;
  if (params.sort) cleanParams.sort = params.sort;
  if (params.page !== undefined) cleanParams.page = params.page;
  if (params.limit !== undefined) cleanParams.limit = params.limit;

  const response = await apiClient.get<PaginatedDoctorSearch>("/api/v1/doctors/search", {
    params: cleanParams,
  });
  return response.data;
}
