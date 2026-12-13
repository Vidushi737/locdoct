import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";
import { normalizeAxiosError } from "../src/services/apiClient";

function axiosErrorWithoutResponse(message: string, code: string): AxiosError {
  return new AxiosError(message, code);
}

function axiosErrorWithResponse(
  status: number,
  data: unknown,
): AxiosError {
  return new AxiosError("Request failed", "ERR_BAD_RESPONSE", undefined, undefined, {
    status,
    statusText: "Error",
    data,
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders() },
  });
}

describe("normalizeAxiosError", () => {
  it("returns user-friendly copy for request timeouts", () => {
    const normalized = normalizeAxiosError(
      axiosErrorWithoutResponse("timeout of 15000ms exceeded", "ECONNABORTED"),
    );

    expect(normalized.code).toBe("REQUEST_TIMEOUT");
    expect(normalized.message).toMatch(/timed out/i);
    expect(normalized.status).toBe(0);
  });

  it("returns user-friendly copy when the network is unreachable", () => {
    const normalized = normalizeAxiosError(
      axiosErrorWithoutResponse("Network Error", "ERR_NETWORK"),
    );

    expect(normalized.code).toBe("NETWORK_ERROR");
    expect(normalized.message).toMatch(/unable to reach the server/i);
  });

  it("falls back to a friendly message for 5xx responses without an envelope", () => {
    const normalized = normalizeAxiosError(axiosErrorWithResponse(503, "Bad Gateway"));

    expect(normalized.status).toBe(503);
    expect(normalized.code).toBe("HTTP_503");
    expect(normalized.message).toMatch(/temporarily unavailable/i);
  });

  it("preserves structured API error envelopes and request IDs", () => {
    const normalized = normalizeAxiosError(
      axiosErrorWithResponse(409, {
        error: {
          code: "SLOT_TAKEN",
          message: "This time slot is already booked.",
          request_id: "req-409",
        },
      }),
    );

    expect(normalized).toEqual({
      status: 409,
      code: "SLOT_TAKEN",
      message: "This time slot is already booked.",
      requestId: "req-409",
    });
  });

  it("keeps the HTTP status message for non-5xx responses without an envelope", () => {
    const normalized = normalizeAxiosError(
      axiosErrorWithResponse(404, "<html>Not found</html>"),
    );

    expect(normalized.status).toBe(404);
    expect(normalized.code).toBe("HTTP_404");
    expect(normalized.message).toBe("Request failed");
  });
});
