import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProtectedRoute } from "../src/components/ProtectedRoute";
import { RoleRoute } from "../src/components/RoleRoute";
import { AuthProvider } from "../src/context/AuthContext";
import { DoctorLayout } from "../src/layouts/DoctorLayout";
import { PatientLayout } from "../src/layouts/PatientLayout";
import { PublicLayout } from "../src/layouts/PublicLayout";
import { DoctorDashboardPage } from "../src/pages/doctor/DoctorDashboardPage";
import { PatientDashboardPage } from "../src/pages/patient/PatientDashboardPage";
import { LoginPage } from "../src/pages/public/LoginPage";
import { RegisterPatientPage } from "../src/pages/public/RegisterPatientPage";
import { apiClient, setAccessToken } from "../src/services/apiClient";
import * as authService from "../src/services/authService";
import * as neonAuthLib from "../src/lib/neonAuth";

function renderApp(initialEntries: string[], bootstrapSession = false) {
  return render(
    <AuthProvider bootstrapSession={bootstrapSession}>
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register/patient" element={<RegisterPatientPage />} />
          </Route>
          <Route element={<ProtectedRoute />}>
            <Route path="/patient" element={<RoleRoute allowedRole="PATIENT" />}>
              <Route element={<PatientLayout />}>
                <Route path="dashboard" element={<PatientDashboardPage />} />
              </Route>
            </Route>
            <Route path="/doctor" element={<RoleRoute allowedRole="DOCTOR" />}>
              <Route element={<DoctorLayout />}>
                <Route path="dashboard" element={<DoctorDashboardPage />} />
              </Route>
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("LOCDOCT Phase 2 Authentication & Role Guards", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
  });

  it("validates login and registration forms with Zod", async () => {
    const user = userEvent.setup();
    renderApp(["/register/patient"]);

    await user.click(screen.getByRole("button", { name: "Register as Patient" }));
    expect(await screen.findByText("Full name must be at least 2 characters")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Password must be at least 8 characters")).toBeInTheDocument();
  });

  it("redirects unauthenticated visitors on protected routes to /login", async () => {
    renderApp(["/patient/dashboard"]);
    expect(await screen.findByRole("heading", { name: "Sign in to LOCDOCT" })).toBeInTheDocument();
  });

  it("redirects DOCTOR user away from /patient/dashboard to /doctor/dashboard", async () => {
    vi.spyOn(authService, "refreshSession").mockResolvedValueOnce({
      access_token: "doctor-access-jwt",
      token_type: "bearer",
      expires_in: 900,
      user: {
        id: "user-doc-1",
        email: "doc@example.com",
        phone: "+919000000002",
        role: "DOCTOR",
        is_active: true,
        email_verified_at: null,
        created_at: new Date().toISOString(),
      },
    });

    renderApp(["/patient/dashboard"], true);

    expect(await screen.findByRole("heading", { name: "Doctor Dashboard" })).toBeInTheDocument();
    expect(screen.getByText("doc@example.com")).toBeInTheDocument();
  });

  it("logs in as PATIENT and navigates to /patient/dashboard", async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, "login").mockResolvedValueOnce({
      access_token: "patient-access-jwt",
      token_type: "bearer",
      expires_in: 900,
      user: {
        id: "user-pat-1",
        email: "pat@example.com",
        phone: "+919000000001",
        role: "PATIENT",
        is_active: true,
        email_verified_at: null,
        created_at: new Date().toISOString(),
      },
    });

    renderApp(["/login"]);

    await user.type(screen.getByLabelText("Email address"), "pat@example.com");
    await user.type(screen.getByLabelText("Password"), "Password123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByRole("heading", { name: "Your health, at a glance" }),
    ).toBeInTheDocument();
  });

  it("shows session-expired message on /login when refresh fails after 401", async () => {
    vi.spyOn(authService, "refreshSession").mockResolvedValueOnce({
      access_token: "initial-jwt",
      token_type: "bearer",
      expires_in: 900,
      user: {
        id: "user-pat-1",
        email: "pat@example.com",
        phone: "+919000000001",
        role: "PATIENT",
        is_active: true,
        email_verified_at: null,
        created_at: new Date().toISOString(),
      },
    });

    renderApp(["/patient/dashboard"], true);
    expect(
      await screen.findByRole("heading", { name: "Your health, at a glance" }),
    ).toBeInTheDocument();

    // Simulate expired access token + failing refresh via Axios response interceptor
    const originalAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      const err = new Error("Request failed with status code 401") as Error & {
        isAxiosError: boolean;
        config: typeof config;
        response: { status: number; data: unknown; headers: Record<string, string>; config: typeof config; statusText: string };
      };
      err.isAxiosError = true;
      err.config = config;
      err.response = {
        status: 401,
        statusText: "Unauthorized",
        headers: {},
        config,
        data: { error: { code: "INVALID_TOKEN", message: "Expired", request_id: "r1" } },
      };
      throw err;
    };

    try {
      await expect(apiClient.get("/api/v1/auth/me")).rejects.toMatchObject({
        status: 401,
      });

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Sign in to LOCDOCT" })).toBeInTheDocument();
      });
      expect(screen.getByRole("status")).toHaveTextContent(
        "Your session has expired. Please sign in again.",
      );
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });

  it("supports Neon Auth sign-in exchange when VITE_NEON_AUTH_URL is configured", async () => {
    const user = userEvent.setup();
    vi.spyOn(neonAuthLib, "isNeonAuthEnabled").mockReturnValue(true);
    vi.spyOn(neonAuthLib, "signInWithNeonAuth").mockResolvedValueOnce("neon-eddsa-jwt-token");
    vi.spyOn(authService, "exchangeNeonAuthSession").mockResolvedValueOnce({
      access_token: "locdoct-exchanged-jwt",
      token_type: "bearer",
      expires_in: 900,
      user: {
        id: "user-neon-1",
        email: "neon@example.com",
        phone: "+919000000099",
        role: "PATIENT",
        is_active: true,
        email_verified_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      },
    });

    renderApp(["/login"]);

    await user.type(screen.getByLabelText("Email address"), "neon@example.com");
    await user.type(screen.getByLabelText("Password"), "Password123");
    await user.click(screen.getByRole("button", { name: "Sign in with Neon Auth" }));

    expect(
      await screen.findByRole("heading", { name: "Your health, at a glance" }),
    ).toBeInTheDocument();
    expect(neonAuthLib.signInWithNeonAuth).toHaveBeenCalledWith("neon@example.com", "Password123");
    expect(authService.exchangeNeonAuthSession).toHaveBeenCalledWith({
      neon_token: "neon-eddsa-jwt-token",
    });
  });
});
