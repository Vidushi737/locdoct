import { useQuery } from "@tanstack/react-query";
import { fetchHealthReady } from "../services/healthService";
import type { HealthReadyResponse, NormalizedApiError } from "../types/api";

export function useHealthReady() {
  return useQuery<HealthReadyResponse, NormalizedApiError>({
    queryKey: ["health", "ready"],
    queryFn: fetchHealthReady,
  });
}
