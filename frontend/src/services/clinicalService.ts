import type {
  Consultation,
  DiagnosisType,
  DoctorPatientListItem,
  DoctorPatientSummary,
  MedicalFile,
  MedicalRecord,
  MedicalRecordAccessLog,
  MedicalRecordType,
  Prescription,
  PrescriptionItemInput,
  PrescriptionVersion,
} from "../types/api";
import { apiClient } from "./apiClient";

export interface ConsultationPayload {
  chief_complaint: string;
  symptoms?: string | null;
  observations?: string | null;
  notes?: string | null;
  follow_up_recommendation?: string | null;
  follow_up_date?: string | null;
  diagnoses: Array<{
    description: string;
    icd10_code?: string | null;
    diagnosis_type: DiagnosisType;
  }>;
}

export async function getAppointmentConsultation(appointmentId: string): Promise<Consultation> {
  const response = await apiClient.get<Consultation>(
    `/api/v1/appointments/${appointmentId}/consultation`,
  );
  return response.data;
}

export async function createConsultation(
  appointmentId: string,
  payload: ConsultationPayload,
): Promise<Consultation> {
  const response = await apiClient.post<Consultation>(
    `/api/v1/appointments/${appointmentId}/consultation`,
    payload,
  );
  return response.data;
}

export async function listPrescriptions(): Promise<Prescription[]> {
  const response = await apiClient.get<Prescription[]>("/api/v1/prescriptions");
  return response.data;
}

export async function createDraftPrescription(
  consultationId: string,
  items: PrescriptionItemInput[],
): Promise<Prescription> {
  const response = await apiClient.post<Prescription>(
    `/api/v1/consultations/${consultationId}/prescriptions`,
    { items },
  );
  return response.data;
}

export async function issuePrescription(prescriptionId: string): Promise<Prescription> {
  const response = await apiClient.post<Prescription>(
    `/api/v1/prescriptions/${prescriptionId}/issue`,
  );
  return response.data;
}

export async function amendPrescription(
  prescriptionId: string,
  payload: { reason: string; items: PrescriptionItemInput[] },
): Promise<Prescription> {
  const response = await apiClient.post<Prescription>(
    `/api/v1/prescriptions/${prescriptionId}/amend`,
    payload,
  );
  return response.data;
}

export async function listPrescriptionVersions(
  prescriptionId: string,
): Promise<PrescriptionVersion[]> {
  const response = await apiClient.get<PrescriptionVersion[]>(
    `/api/v1/prescriptions/${prescriptionId}/versions`,
  );
  return response.data;
}

export async function downloadPrescriptionPdf(prescriptionId: string): Promise<Blob> {
  const response = await apiClient.get<Blob>(`/api/v1/prescriptions/${prescriptionId}/pdf`, {
    responseType: "blob",
  });
  return response.data;
}

export async function listMedicalRecords(): Promise<MedicalRecord[]> {
  const response = await apiClient.get<MedicalRecord[]>("/api/v1/medical-records");
  return response.data;
}

export async function createMedicalRecord(payload: {
  record_type: MedicalRecordType;
  title: string;
  description?: string | null;
  is_private: boolean;
}): Promise<MedicalRecord> {
  const response = await apiClient.post<MedicalRecord>("/api/v1/medical-records", payload);
  return response.data;
}

export async function updateMedicalRecordSharing(
  recordId: string,
  payload: { is_private: boolean; shared_with_doctor_ids: string[] },
): Promise<MedicalRecord> {
  const response = await apiClient.patch<MedicalRecord>(
    `/api/v1/medical-records/${recordId}/sharing`,
    payload,
  );
  return response.data;
}

export async function uploadMedicalRecordFile(
  recordId: string,
  file: File,
): Promise<MedicalFile> {
  const form = new FormData();
  form.append("file", file);
  const response = await apiClient.post<MedicalFile>(
    `/api/v1/medical-records/${recordId}/files`,
    form,
    { headers: { "Content-Type": "multipart/form-data" } },
  );
  return response.data;
}

export async function deleteMedicalRecord(recordId: string): Promise<void> {
  await apiClient.delete(`/api/v1/medical-records/${recordId}`);
}

export async function downloadMedicalFile(fileId: string): Promise<Blob> {
  const response = await apiClient.get<Blob>(`/api/v1/files/${fileId}/download`, {
    responseType: "blob",
  });
  return response.data;
}

export async function listMedicalRecordAccessLogs(): Promise<MedicalRecordAccessLog[]> {
  const response = await apiClient.get<MedicalRecordAccessLog[]>(
    "/api/v1/medical-records/access-logs",
  );
  return response.data;
}

export async function listDoctorPatients(): Promise<DoctorPatientListItem[]> {
  const response = await apiClient.get<DoctorPatientListItem[]>("/api/v1/doctor/patients");
  return response.data;
}

export async function getDoctorPatientSummary(patientId: string): Promise<DoctorPatientSummary> {
  const response = await apiClient.get<DoctorPatientSummary>(
    `/api/v1/doctor/patients/${patientId}/summary`,
  );
  return response.data;
}
