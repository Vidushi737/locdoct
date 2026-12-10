import type { ChamberFormValues } from "../schemas/chamberSchema";
import type { Chamber } from "../types/api";
import { apiClient } from "./apiClient";

function toChamberPayload(values: ChamberFormValues) {
  return {
    name: values.name.trim(),
    address_line1: values.address_line1.trim(),
    address_line2: values.address_line2?.trim() ? values.address_line2.trim() : null,
    city: values.city.trim(),
    postal_code: values.postal_code.trim(),
    formatted_address: values.formatted_address?.trim() ? values.formatted_address.trim() : undefined,
    locality: values.locality?.trim() ? values.locality.trim() : undefined,
    state: values.state?.trim() ? values.state.trim() : undefined,
    country: values.country?.trim() ? values.country.trim() : undefined,
    osm_place_id: values.osm_place_id?.trim() ? values.osm_place_id.trim() : undefined,
    lat: values.lat,
    lng: values.lng,
    phone: values.phone.trim(),
    consultation_fee: values.consultation_fee.toFixed(2),
    currency: values.currency.trim().toUpperCase(),
    timezone: values.timezone.trim(),
    slot_duration_minutes: values.slot_duration_minutes,
    notes: values.notes?.trim() ? values.notes.trim() : null,
    is_active: values.is_active,
  };
}

export async function fetchMyChambers(): Promise<Chamber[]> {
  const response = await apiClient.get<Chamber[]>("/api/v1/chambers");
  return response.data;
}

export async function createChamber(values: ChamberFormValues): Promise<Chamber> {
  const response = await apiClient.post<Chamber>("/api/v1/chambers", toChamberPayload(values));
  return response.data;
}

export async function updateChamber(chamberId: string, values: ChamberFormValues): Promise<Chamber> {
  const response = await apiClient.put<Chamber>(
    `/api/v1/chambers/${chamberId}`,
    toChamberPayload(values),
  );
  return response.data;
}

export async function deleteChamber(chamberId: string): Promise<void> {
  await apiClient.delete(`/api/v1/chambers/${chamberId}`);
}
