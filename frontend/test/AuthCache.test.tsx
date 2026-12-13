import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "../src/app/queryClient";
import { AuthProvider, useAuth } from "../src/context/AuthContext";
import * as authService from "../src/services/authService";

vi.mock("../src/lib/neonAuth", () => ({
  isNeonAuthEnabled: () => false,
  signInWithNeonAuth: vi.fn(),
  signOutNeonAuth: vi.fn().mockResolvedValue(undefined),
  signUpWithNeonAuth: vi.fn(),
}));

function LogoutHarness() {
  const { logout } = useAuth();
  return (
    <button type="button" onClick={() => void logout()}>
      Log out
    </button>
  );
}

describe("AuthProvider cache isolation", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient.clear();
  });

  it("clears cached patient data on logout so the next user cannot see it", async () => {
    vi.spyOn(authService, "logout").mockResolvedValueOnce(undefined);
    queryClient.setQueryData(["patient", "medical-records"], [
      { id: "rec-1", title: "Private patient record" },
    ]);
    expect(queryClient.getQueryData(["patient", "medical-records"])).toBeDefined();

    const user = userEvent.setup();
    render(
      <AuthProvider bootstrapSession={false}>
        <LogoutHarness />
      </AuthProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Log out" }));

    await waitFor(() => expect(authService.logout).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      expect(queryClient.getQueryData(["patient", "medical-records"])).toBeUndefined();
    });
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });
});
