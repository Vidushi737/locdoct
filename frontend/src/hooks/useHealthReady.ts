import { useQuery } from "@tanstack/react-query";
import { fetchHealthReady } from "../services/healthService";
import type { HealthReadyResponse, NormalizedApiError } from "../types/api";

export const HEALTH_REFETCH_INTERVAL_MS = 30_000;

export function useHealthReady() {
  return useQuery<HealthReadyResponse, NormalizedApiError>({
    queryKey: ["health", "ready"],
    queryFn: fetchHealthReady,
    refetchInterval: HEALTH_REFETCH_INTERVAL_MS,
    refetchOnWindowFocus: true,
    retry: false,
  });
}
