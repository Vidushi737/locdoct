import type {
  Medicine,
  MedicineAvailabilityResponse,
  MedicineEnquiry,
} from "../types/api";
import { apiClient } from "./apiClient";

export async function searchMedicines(params: {
  q?: string;
  strength?: string;
  form?: string;
}): Promise<Medicine[]> {
  const response = await apiClient.get<Medicine[]>("/api/v1/medfind/medicines/search", {
    params,
  });
  return response.data;
}

export async function getMedicineAvailability(
  medicineId: string,
  coords?: { lat: number; lng: number },
): Promise<MedicineAvailabilityResponse> {
  const response = await apiClient.get<MedicineAvailabilityResponse>(
    `/api/v1/medfind/medicines/${medicineId}/availability`,
    { params: coords },
  );
  return response.data;
}

export async function createMedicineEnquiry(payload: {
  pharmacy_id: string;
  medicine_id: string;
  prescription_id?: string | null;
  requested_quantity: number;
  notes?: string | null;
}): Promise<MedicineEnquiry> {
  const idemKey =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`;
  const response = await apiClient.post<MedicineEnquiry>("/api/v1/medfind/enquiries", payload, {
    headers: { "Idempotency-Key": idemKey },
  });
  return response.data;
}

export async function listMedicineEnquiries(): Promise<MedicineEnquiry[]> {
  const response = await apiClient.get<MedicineEnquiry[]>("/api/v1/medfind/enquiries");
  return response.data;
}
