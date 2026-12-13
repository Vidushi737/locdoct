import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { localIsoDate } from "../src/utils/dates";

describe("localIsoDate", () => {
  beforeAll(() => {
    vi.stubEnv("TZ", "Asia/Kolkata");
  });

  afterAll(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("uses the local calendar date during early-morning IST hours", () => {
    // 01:30 on 13 Dec in India is still 12 Dec in UTC.
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-12T20:00:00Z"));

    expect(new Date().toISOString().slice(0, 10)).toBe("2026-12-12");
    expect(localIsoDate()).toBe("2026-12-13");
  });

  it("formats an explicit date without timezone conversion", () => {
    expect(localIsoDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});
