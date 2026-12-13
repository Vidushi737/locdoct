import axios from "axios";
import { healthReadySchema } from "../schemas/healthSchema";
import type { HealthReadyResponse } from "../types/api";
import { apiClient, normalizeAxiosError } from "./apiClient";

// The free Render instance can take up to a minute to wake from sleep, so the
// readiness probe needs a longer budget than the default API timeout.
export const HEALTH_READY_TIMEOUT_MS = 65_000;

export async function fetchHealthReady(): Promise<HealthReadyResponse> {
  try {
    const response = await apiClient.get("/health/ready", {
      timeout: HEALTH_READY_TIMEOUT_MS,
    });
    return healthReadySchema.parse(response.data);
  } catch (error) {
    // 503 responses from /health/ready still include structured check details
    if (axios.isAxiosError(error) && error.response?.data) {
      const parsed = healthReadySchema.safeParse(error.response.data);
      if (parsed.success) {
        return parsed.data;
      }
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      "message" in error &&
      "status" in error
    ) {
      throw error;
    }
    throw normalizeAxiosError(error);
  }
}
