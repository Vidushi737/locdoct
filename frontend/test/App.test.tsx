import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "../src/components/ErrorBoundary";
import { NotFound } from "../src/components/NotFound";
import { AuthProvider } from "../src/context/AuthContext";
import { DoctorLayout } from "../src/layouts/DoctorLayout";
import { PatientLayout } from "../src/layouts/PatientLayout";
import { PublicLayout } from "../src/layouts/PublicLayout";
import { DoctorDashboardPage } from "../src/pages/doctor/DoctorDashboardPage";
import { PatientDashboardPage } from "../src/pages/patient/PatientDashboardPage";
import { HomePage } from "../src/pages/public/HomePage";
import { SystemStatusPage } from "../src/pages/public/SystemStatusPage";
import { apiClient } from "../src/services/apiClient";

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider bootstrapSession={false}>{ui}</AuthProvider>
    </QueryClientProvider>,
  );
}

describe("LOCDOCT Phase 1 Frontend Foundation", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders Public, Patient, and Doctor layouts and NotFound route", () => {
    const { unmount } = render(
      <AuthProvider bootstrapSession={false}>
        <MemoryRouter initialEntries={["/"]}>
          <Routes>
            <Route element={<PublicLayout />}>
              <Route path="/" element={<HomePage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(screen.queryByRole("navigation", { name: "Public navigation" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "LOCDOCT" })).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "LOCDOCT Doctor Logo" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /create account/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /know more/i })).toBeInTheDocument();
    expect(screen.getByTestId("hero-particles").querySelector("canvas.particles-canvas")).not.toBeNull();
    unmount();

    vi.spyOn(apiClient, "get").mockImplementation(async (url) => {
      if (url === "/api/v1/patients/me") {
        return {
          data: {
            id: "patient-1",
            user_id: "user-1",
            full_name: "Aarav Sharma",
            date_of_birth: "1990-04-12",
            gender: "MALE",
            blood_group: "O+",
            address_line1: null,
            city: "Pune",
            postal_code: null,
            lat: null,
            lng: null,
            medical_history_summary: null,
            allergies: [],
            emergency_contacts: [],
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
          },
        } as never;
      }
      if (url === "/api/v1/appointments") {
        return { data: { items: [], page: 1, limit: 20, total: 0 } } as never;
      }
      throw new Error(`Unexpected GET ${url}`);
    });

    const patient = render(
      <AuthProvider bootstrapSession={false}>
        <MemoryRouter initialEntries={["/patient/dashboard"]}>
          <Routes>
            <Route path="/patient" element={<PatientLayout />}>
              <Route path="dashboard" element={<PatientDashboardPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(screen.getByRole("navigation", { name: "Patient navigation" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your health, at a glance" })).toBeInTheDocument();
    patient.unmount();

    const doctor = render(
      <AuthProvider bootstrapSession={false}>
        <MemoryRouter initialEntries={["/doctor/dashboard"]}>
          <Routes>
            <Route path="/doctor" element={<DoctorLayout />}>
              <Route path="dashboard" element={<DoctorDashboardPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(screen.getByRole("navigation", { name: "Doctor navigation" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Doctor Dashboard" })).toBeInTheDocument();
    doctor.unmount();

    render(
      <MemoryRouter initialEntries={["/unknown"]}>
        <Routes>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  });

  it("ErrorBoundary catches rendering errors", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    function ExplodingComponent(): React.ReactElement {
      throw new Error("Simulated render crash");
    }

    render(
      <ErrorBoundary>
        <ExplodingComponent />
      </ErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    expect(screen.getByRole("alert")).toHaveTextContent("Simulated render crash");
    consoleSpy.mockRestore();
  });

  it("SystemStatusPage shows healthy state when API responds 200", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValueOnce({
      data: {
        status: "ok",
        app: "LOCDOCT",
        checks: { db: "ok", redis: "ok" },
        request_id: "req-ok-1",
      },
    });

    renderWithQuery(<SystemStatusPage />);

    await waitFor(() => {
      expect(screen.getByText("Operational")).toBeInTheDocument();
    });
    expect(screen.getByText("Request ID: req-ok-1")).toBeInTheDocument();
    expect(screen.getByText(/Auto-refreshes every 30 seconds/i)).toBeInTheDocument();
    expect(screen.getByText(/Last checked/i)).toBeInTheDocument();
  });

  it("SystemStatusPage displays API error state when backend request fails", async () => {
    vi.spyOn(apiClient, "get").mockRejectedValueOnce({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Unable to connect to backend.",
      requestId: "req-fail-503",
    });

    renderWithQuery(<SystemStatusPage />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Backend unavailable (SERVICE_UNAVAILABLE)",
      );
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Unable to connect to backend.");
    expect(screen.getByRole("alert")).toHaveTextContent("Request ID: req-fail-503");
  });
});
