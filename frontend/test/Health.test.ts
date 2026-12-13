import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../src/services/apiClient";
import {
  fetchHealthReady,
  HEALTH_READY_TIMEOUT_MS,
} from "../src/services/healthService";

describe("fetchHealthReady", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses an extended timeout so free-tier cold starts are not reported as outages", async () => {
    const getSpy = vi.spyOn(apiClient, "get").mockResolvedValueOnce({
      data: {
        status: "ok",
        app: "LOCDOCT",
        checks: { db: "ok", redis: "ok" },
        request_id: "req-health-1",
      },
    } as never);

    const result = await fetchHealthReady();

    expect(getSpy).toHaveBeenCalledWith("/health/ready", {
      timeout: HEALTH_READY_TIMEOUT_MS,
    });
    expect(result.status).toBe("ok");
  });

  it("surfaces structured 503 readiness payloads as degraded data", async () => {
    const degraded = {
      status: "degraded",
      app: "LOCDOCT",
      checks: { db: "ok", redis: "ConnectionError" },
      request_id: "req-health-2",
    };
    vi.spyOn(apiClient, "get").mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 503, data: degraded },
    });

    await expect(fetchHealthReady()).resolves.toEqual(degraded);
  });
});
