import type {
  Appointment,
  AppointmentDetail,
  DailyScheduleResponse,
  DoctorDashboard,
  PaginatedAppointments,
  RescheduleRequestItem,
} from "../types/api";
import { apiClient } from "./apiClient";

export async function bookAppointment(payload: {
  chamber_id: string;
  slot_start: string;
  slot_end: string;
  reason?: string | null;
  idempotencyKey?: string;
}): Promise<Appointment> {
  const idemKey =
    payload.idempotencyKey ??
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

  const response = await apiClient.post<Appointment>(
    "/api/v1/appointments",
    {
      chamber_id: payload.chamber_id,
      slot_start: payload.slot_start,
      slot_end: payload.slot_end,
      reason: payload.reason?.trim() ? payload.reason.trim() : null,
    },
    {
      headers: { "Idempotency-Key": idemKey },
    },
  );
  return response.data;
}

export async function fetchPatientAppointments(params?: {
  status?: string;
  page?: number;
  limit?: number;
}): Promise<PaginatedAppointments> {
  const response = await apiClient.get<PaginatedAppointments>("/api/v1/appointments", { params });
  return response.data;
}

export async function fetchDoctorAppointments(params?: {
  status?: string;
  date?: string;
  chamber_id?: string;
  page?: number;
  limit?: number;
}): Promise<PaginatedAppointments> {
  const response = await apiClient.get<PaginatedAppointments>("/api/v1/doctor/appointments", {
    params,
  });
  return response.data;
}

export async function fetchAppointmentDetail(appointmentId: string): Promise<AppointmentDetail> {
  const response = await apiClient.get<AppointmentDetail>(
    `/api/v1/appointments/${appointmentId}`,
  );
  return response.data;
}

export async function cancelAppointment(
  appointmentId: string,
  reason?: string,
): Promise<Appointment> {
  const response = await apiClient.post<Appointment>(
    `/api/v1/appointments/${appointmentId}/cancel`,
    { reason: reason?.trim() || null },
  );
  return response.data;
}

export async function requestAppointmentReschedule(
  appointmentId: string,
  payload: { proposed_slot_start: string; proposed_slot_end: string; reason?: string },
): Promise<RescheduleRequestItem> {
  const response = await apiClient.post<RescheduleRequestItem>(
    `/api/v1/appointments/${appointmentId}/reschedule-request`,
    payload,
  );
  return response.data;
}

export async function confirmAppointment(appointmentId: string): Promise<Appointment> {
  const response = await apiClient.post<Appointment>(
    `/api/v1/appointments/${appointmentId}/confirm`,
  );
  return response.data;
}

export async function rejectAppointment(
  appointmentId: string,
  reason?: string,
): Promise<Appointment> {
  const response = await apiClient.post<Appointment>(
    `/api/v1/appointments/${appointmentId}/reject`,
    { reason: reason?.trim() || null },
  );
  return response.data;
}

export async function completeAppointment(appointmentId: string): Promise<Appointment> {
  const response = await apiClient.post<Appointment>(
    `/api/v1/appointments/${appointmentId}/complete`,
  );
  return response.data;
}

export async function markAppointmentNoShow(appointmentId: string): Promise<Appointment> {
  const response = await apiClient.post<Appointment>(
    `/api/v1/appointments/${appointmentId}/no-show`,
  );
  return response.data;
}

export async function doctorRescheduleAppointment(
  appointmentId: string,
  payload: { new_slot_start: string; new_slot_end: string; reason?: string },
): Promise<Appointment> {
  const response = await apiClient.post<Appointment>(
    `/api/v1/appointments/${appointmentId}/reschedule`,
    payload,
  );
  return response.data;
}

export async function fetchDoctorDashboard(): Promise<DoctorDashboard> {
  const response = await apiClient.get<DoctorDashboard>("/api/v1/doctor/dashboard");
  return response.data;
}

export async function fetchDoctorDailySchedule(params?: {
  date?: string;
  chamber_id?: string;
}): Promise<DailyScheduleResponse> {
  const response = await apiClient.get<DailyScheduleResponse>("/api/v1/doctor/daily-schedule", {
    params,
  });
  return response.data;
}

export async function updateAppointmentNotes(
  appointmentId: string,
  doctorNotes: string | null,
): Promise<Appointment> {
  const response = await apiClient.patch<Appointment>(
    `/api/v1/appointments/${appointmentId}/notes`,
    { doctor_notes: doctorNotes?.trim() ? doctorNotes.trim() : null },
  );
  return response.data;
}
