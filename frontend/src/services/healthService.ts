import axios from "axios";
import { healthReadySchema } from "../schemas/healthSchema";
import type { HealthReadyResponse } from "../types/api";
import { apiClient, normalizeAxiosError } from "./apiClient";

export async function fetchHealthReady(): Promise<HealthReadyResponse> {
  try {
    const response = await apiClient.get("/health/ready");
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
