import type {
  ChamberAvailability,
  ChamberBreak,
  ChamberSchedule,
  DateOverrideBreakInput,
  DateOverrideRecord,
  DoctorLeave,
  SlotRecord,
} from "../types/api";
import { apiClient } from "./apiClient";

export interface ScheduleCreateInput {
  weekday: number;
  open_time: string;
  close_time: string;
  slot_duration_override_minutes?: number | null;
  is_active?: boolean;
  breaks?: Array<{ start_time: string; end_time: string; label?: string | null }>;
}

export async function fetchChamberSchedules(chamberId: string): Promise<ChamberSchedule[]> {
  const response = await apiClient.get<ChamberSchedule[]>(
    `/api/v1/chambers/${chamberId}/schedules`,
  );
  return response.data;
}

export async function createChamberSchedule(
  chamberId: string,
  payload: ScheduleCreateInput,
): Promise<ChamberSchedule> {
  const response = await apiClient.post<ChamberSchedule>(
    `/api/v1/chambers/${chamberId}/schedules`,
    payload,
  );
  return response.data;
}

export async function deleteChamberSchedule(chamberId: string, scheduleId: string): Promise<void> {
  await apiClient.delete(`/api/v1/chambers/${chamberId}/schedules/${scheduleId}`);
}

export async function addChamberBreak(
  chamberId: string,
  scheduleId: string,
  payload: { start_time: string; end_time: string; label?: string | null },
): Promise<ChamberBreak> {
  const response = await apiClient.post<ChamberBreak>(
    `/api/v1/chambers/${chamberId}/schedules/${scheduleId}/breaks`,
    payload,
  );
  return response.data;
}

export async function deleteChamberBreak(
  chamberId: string,
  scheduleId: string,
  breakId: string,
): Promise<void> {
  await apiClient.delete(`/api/v1/chambers/${chamberId}/schedules/${scheduleId}/breaks/${breakId}`);
}

export async function fetchMyLeaves(): Promise<DoctorLeave[]> {
  const response = await apiClient.get<DoctorLeave[]>("/api/v1/doctors/me/leaves");
  return response.data;
}

export async function createMyLeave(payload: {
  chamber_id?: string | null;
  start_date: string;
  end_date: string;
  reason?: string | null;
}): Promise<DoctorLeave> {
  const response = await apiClient.post<DoctorLeave>("/api/v1/doctors/me/leaves", payload);
  return response.data;
}

export async function deleteMyLeave(leaveId: string): Promise<void> {
  await apiClient.delete(`/api/v1/doctors/me/leaves/${leaveId}`);
}

export async function fetchChamberAvailability(
  chamberId: string,
  fromDate: string,
  toDate: string,
  includeUnavailable = false,
): Promise<ChamberAvailability> {
  const response = await apiClient.get<ChamberAvailability>(
    `/api/v1/chambers/${chamberId}/availability`,
    {
      params: {
        from: fromDate,
        to: toDate,
        include_unavailable: includeUnavailable,
      },
    },
  );
  return response.data;
}

export async function closeChamberSlot(
  chamberId: string,
  slotStart: string,
  slotEnd: string,
): Promise<SlotRecord> {
  const response = await apiClient.post<SlotRecord>(
    `/api/v1/chambers/${chamberId}/slots/close`,
    { slot_start: slotStart, slot_end: slotEnd },
  );
  return response.data;
}

export async function openChamberSlot(
  chamberId: string,
  slotStart: string,
  slotEnd: string,
): Promise<SlotRecord> {
  const response = await apiClient.post<SlotRecord>(
    `/api/v1/chambers/${chamberId}/slots/open`,
    { slot_start: slotStart, slot_end: slotEnd },
  );
  return response.data;
}

export async function openSlotById(slotId: string): Promise<SlotRecord> {
  const response = await apiClient.post<SlotRecord>(`/api/v1/slots/${slotId}/open`);
  return response.data;
}

export async function createBatchChamberSchedules(
  chamberId: string,
  payload: {
    weekdays: number[];
    open_time: string;
    close_time: string;
    slot_duration_override_minutes?: number | null;
    is_active?: boolean;
    breaks?: DateOverrideBreakInput[];
    replace_existing_for_weekdays?: boolean;
  },
): Promise<ChamberSchedule[]> {
  const response = await apiClient.post<ChamberSchedule[]>(
    `/api/v1/chambers/${chamberId}/schedules/batch`,
    payload,
  );
  return response.data;
}

export async function fetchDateOverrides(chamberId: string): Promise<DateOverrideRecord[]> {
  const response = await apiClient.get<DateOverrideRecord[]>(
    `/api/v1/chambers/${chamberId}/overrides`,
  );
  return response.data;
}

export async function upsertDateOverride(
  chamberId: string,
  payload: {
    override_date: string;
    is_available: boolean;
    open_time?: string | null;
    close_time?: string | null;
    slot_duration_override_minutes?: number | null;
    breaks?: DateOverrideBreakInput[];
    reason?: string | null;
  },
): Promise<DateOverrideRecord> {
  const response = await apiClient.put<DateOverrideRecord>(
    `/api/v1/chambers/${chamberId}/overrides`,
    payload,
  );
  return response.data;
}

export async function deleteDateOverride(chamberId: string, overrideId: string): Promise<void> {
  await apiClient.delete(`/api/v1/chambers/${chamberId}/overrides/${overrideId}`);
}
