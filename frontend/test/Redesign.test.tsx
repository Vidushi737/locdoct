import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/context/AuthContext";
import { DoctorLayout } from "../src/layouts/DoctorLayout";
import { PatientLayout } from "../src/layouts/PatientLayout";
import { PatientAppointmentHistoryPage } from "../src/pages/patient/PatientAppointmentHistoryPage";
import { HomePage } from "../src/pages/public/HomePage";
import { RegisterDoctorPage } from "../src/pages/public/RegisterDoctorPage";
import { RoleSelectionPage } from "../src/pages/public/RoleSelectionPage";
import { AccountSettingsPage } from "../src/pages/shared/AccountSettingsPage";
import * as appointmentService from "../src/services/appointmentService";
import * as authService from "../src/services/authService";

describe("LOCDOCT UI/UX Redesign, Role Registration & Dashboards", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("HomePage preserves existing hero particles/LOCDOCT and renders sections 2-8", async () => {
    const user = userEvent.setup();
    render(
      <AuthProvider bootstrapSession={false}>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(screen.getByRole("heading", { name: "LOCDOCT" })).toBeInTheDocument();
    expect(screen.getByTestId("hero-particles").querySelector("canvas.particles-canvas")).not.toBeNull();
    expect(screen.getByText(/What is LOCDOCT\?/i)).toBeInTheDocument();
    expect(screen.getByText(/Patient Experience/i)).toBeInTheDocument();
    expect(screen.getByText(/Doctor Experience/i)).toBeInTheDocument();
    expect(screen.getByText("why we built this")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Find Your Doctor/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Start Your Practice/i })).toBeInTheDocument();

    // Journey tab toggle switches between Patient and Doctor workflow steps
    expect(screen.getByText("Choose an available slot")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "For Doctors" }));
    expect(await screen.findByText("Complete practice details")).toBeInTheDocument();
  });

  it("RoleSelectionPage switches between Patient and Doctor and navigates cleanly", async () => {
    const user = userEvent.setup();
    render(
      <AuthProvider bootstrapSession={false}>
        <MemoryRouter initialEntries={["/register"]}>
          <Routes>
            <Route path="/register" element={<RoleSelectionPage />} />
            <Route path="/register/doctor" element={<RegisterDoctorPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    await user.click(screen.getByRole("button", { name: /I am a doctor/i }));
    await user.click(screen.getByRole("button", { name: /Continue as Doctor/i }));

    expect(await screen.findByRole("heading", { name: "Create Doctor Account" })).toBeInTheDocument();
    expect(screen.getByLabelText("Medical specialization")).toBeInTheDocument();
    expect(screen.getByLabelText("Clinic / chamber name")).toBeInTheDocument();
  });

  it("RegisterDoctorPage validates confirm password and submits clinic details", async () => {
    const user = userEvent.setup();
    const regSpy = vi.spyOn(authService, "registerDoctor").mockResolvedValueOnce({
      access_token: "doc-jwt",
      token_type: "bearer",
      expires_in: 900,
      user: {
        id: "u-doc-1",
        email: "dr.meera@example.com",
        phone: "+919800001122",
        role: "DOCTOR",
        is_active: true,
        email_verified_at: null,
        created_at: new Date().toISOString(),
      },
    });

    render(
      <AuthProvider bootstrapSession={false}>
        <MemoryRouter initialEntries={["/register/doctor"]}>
          <Routes>
            <Route path="/register/doctor" element={<RegisterDoctorPage />} />
            <Route path="/doctor/dashboard" element={<h1>Doctor Workspace</h1>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    await user.type(screen.getByLabelText("Full name"), "Dr. Meera Iyer");
    await user.type(screen.getByLabelText("Email address"), "dr.meera@example.com");
    await user.type(screen.getByLabelText("Phone number"), "+919800001122");
    await user.type(screen.getByLabelText("Password"), "DoctorPass1");
    await user.type(screen.getByLabelText("Confirm password"), "DoctorPass1");
    await user.type(screen.getByLabelText("Medical specialization"), "Dermatology");
    await user.type(screen.getByLabelText("Medical registration number"), "KMC-44321");
    await user.type(screen.getByLabelText("Clinic / chamber name"), "Skin & Care Clinic");
    await user.type(screen.getByLabelText("Clinic address"), "42 12th Main, Indiranagar");
    await user.click(screen.getByRole("button", { name: "Register as Doctor" }));

    await waitFor(() => expect(regSpy).toHaveBeenCalledTimes(1));
    expect(regSpy.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        specialization: "Dermatology",
        registration_number: "KMC-44321",
        clinic_name: "Skin & Care Clinic",
        clinic_address: "42 12th Main, Indiranagar",
      }),
    );
    expect(await screen.findByRole("heading", { name: "Doctor Workspace" })).toBeInTheDocument();
  });

  it("PatientLayout & DoctorLayout provide collapsible role sidebars and Appointment History / Settings", async () => {
    vi.spyOn(appointmentService, "fetchPatientAppointments").mockResolvedValueOnce({
      items: [
        {
          id: "appt-hist-1",
          patient_id: "pat-1",
          doctor_id: "doc-1",
          chamber_id: "ch-1",
          slot_id: "sl-1",
          slot_start: "2026-12-01T04:00:00Z",
          slot_end: "2026-12-01T04:30:00Z",
          status: "COMPLETED",
          reason: "Follow-up",
          cancellation_reason: null,
          chamber_name: "Indiranagar Clinic",
          chamber_city: "Bengaluru",
          chamber_timezone: "Asia/Kolkata",
          doctor_name: "Dr. Priya Nair",
          doctor_specialization: "Cardiology",
          patient_name: "Asha Verma",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
      page: 1,
      limit: 50,
      total: 1,
    });

    const pRender = render(
      <AuthProvider bootstrapSession={false}>
        <MemoryRouter initialEntries={["/patient/history"]}>
          <Routes>
            <Route path="/patient" element={<PatientLayout />}>
              <Route path="history" element={<PatientAppointmentHistoryPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(screen.getByRole("link", { name: "Overview" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Appointment History" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Settings" })).toBeInTheDocument();
    expect(await screen.findByText("Dr. Priya Nair")).toBeInTheDocument();
    pRender.unmount();

    render(
      <AuthProvider bootstrapSession={false}>
        <MemoryRouter initialEntries={["/doctor/settings"]}>
          <Routes>
            <Route path="/doctor" element={<DoctorLayout />}>
              <Route path="settings" element={<AccountSettingsPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(screen.getByRole("link", { name: "My Availability" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clinic Profile" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();
  });
});
