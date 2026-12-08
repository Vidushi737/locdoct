import type {
  AllergyFormValues,
  EmergencyContactFormValues,
  LocationFormValues,
  PatientProfileFormValues,
} from "../schemas/profileSchema";
import type { Allergy, EmergencyContact, PatientProfile } from "../types/api";
import { apiClient } from "./apiClient";

export async function fetchMyPatientProfile(): Promise<PatientProfile> {
  const response = await apiClient.get<PatientProfile>("/api/v1/patients/me");
  return response.data;
}

export async function updateMyPatientProfile(
  payload: PatientProfileFormValues,
): Promise<PatientProfile> {
  const normalized = {
    full_name: payload.full_name,
    date_of_birth: payload.date_of_birth || null,
    gender: payload.gender || null,
    blood_group: payload.blood_group || null,
    address_line1: payload.address_line1 || null,
    city: payload.city || null,
    postal_code: payload.postal_code || null,
    medical_history_summary: payload.medical_history_summary || null,
  };
  const response = await apiClient.put<PatientProfile>("/api/v1/patients/me", normalized);
  return response.data;
}

export async function updateMyPatientLocation(
  payload: LocationFormValues,
): Promise<{ lat: number; lng: number }> {
  const response = await apiClient.put<{ lat: number; lng: number }>(
    "/api/v1/patients/me/location",
    payload,
  );
  return response.data;
}

export async function addPatientAllergy(payload: AllergyFormValues): Promise<Allergy> {
  const response = await apiClient.post<Allergy>("/api/v1/patients/me/allergies", {
    allergen: payload.allergen,
    reaction: payload.reaction || null,
    severity: payload.severity || null,
  });
  return response.data;
}

export async function deletePatientAllergy(allergyId: string): Promise<void> {
  await apiClient.delete(`/api/v1/patients/me/allergies/${allergyId}`);
}

export async function addPatientEmergencyContact(
  payload: EmergencyContactFormValues,
): Promise<EmergencyContact> {
  const response = await apiClient.post<EmergencyContact>(
    "/api/v1/patients/me/emergency-contacts",
    payload,
  );
  return response.data;
}

export async function deletePatientEmergencyContact(contactId: string): Promise<void> {
  await apiClient.delete(`/api/v1/patients/me/emergency-contacts/${contactId}`);
}
