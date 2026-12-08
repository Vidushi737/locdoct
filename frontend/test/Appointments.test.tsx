import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/context/AuthContext";
import { DoctorAppointmentsPage } from "../src/pages/doctor/DoctorAppointmentsPage";
import { DoctorDashboardPage } from "../src/pages/doctor/DoctorDashboardPage";
import { DoctorSchedulesPage } from "../src/pages/doctor/DoctorSchedulesPage";
import { PatientAppointmentsPage } from "../src/pages/patient/PatientAppointmentsPage";
import { DoctorPublicProfilePage } from "../src/pages/public/DoctorPublicProfilePage";
import * as appointmentService from "../src/services/appointmentService";
import * as authService from "../src/services/authService";
import * as chamberService from "../src/services/chamberService";
import * as doctorService from "../src/services/doctorService";
import * as schedulingService from "../src/services/schedulingService";
import type { Appointment } from "../src/types/api";

const SAMPLE_APPT: Appointment = {
  id: "appt-1",
  patient_id: "pat-1",
  doctor_id: "doc-1",
  chamber_id: "ch-1",
  slot_id: "sl-1",
  slot_start: "2026-12-15T04:00:00Z",
  slot_end: "2026-12-15T04:30:00Z",
  status: "PENDING",
  reason: "Routine checkup",
  cancellation_reason: null,
  chamber_name: "Indiranagar Heart Clinic",
  chamber_city: "Bengaluru",
  chamber_timezone: "Asia/Kolkata",
  doctor_name: "Dr. Priya Nair",
  doctor_specialization: "Cardiology",
  patient_name: "Asha Verma",
  created_at: "2026-12-08T10:00:00Z",
  updated_at: "2026-12-08T10:00:00Z",
};

describe("LOCDOCT Phase 5 Scheduling & Appointments UI", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("DoctorPublicProfilePage loads availability slots and books for signed-in patient", async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, "refreshSession").mockResolvedValueOnce({
      access_token: "pat-jwt",
      token_type: "bearer",
      expires_in: 900,
      user: {
        id: "u-pat-1",
        email: "asha@example.com",
        phone: "+919800000101",
        role: "PATIENT",
        is_active: true,
        email_verified_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      },
    });
    vi.spyOn(doctorService, "fetchPublicDoctorProfile").mockResolvedValueOnce({
      id: "doc-1",
      full_name: "Dr. Priya Nair",
      specialization: "Cardiology",
      registration_council: "KMC",
      experience_years: 12,
      bio: null,
      photo_url: null,
      verification_status: "VERIFIED",
      is_verified: true,
      qualifications: [],
      chambers: [
        {
          id: "ch-1",
          name: "Indiranagar Heart Clinic",
          address_line1: "100 Feet Road",
          address_line2: null,
          city: "Bengaluru",
          postal_code: "560038",
          lat: 12.9784,
          lng: 77.6408,
          phone: "+919800000111",
          consultation_fee: "700.00",
          currency: "INR",
          timezone: "Asia/Kolkata",
          slot_duration_minutes: 30,
          notes: null,
          is_active: true,
        },
      ],
    });
    vi.spyOn(schedulingService, "fetchChamberAvailability").mockResolvedValue({
      chamber_id: "ch-1",
      timezone: "Asia/Kolkata",
      slot_duration_minutes: 30,
      days: [
        {
          date: "2026-12-15",
          weekday: 1,
          is_on_leave: false,
          slots: [
            {
              slot_id: null,
              slot_start: "2026-12-15T04:00:00Z",
              slot_end: "2026-12-15T04:30:00Z",
              local_start: "09:30",
              local_end: "10:00",
              status: "AVAILABLE",
            },
          ],
        },
      ],
    });
    const bookSpy = vi
      .spyOn(appointmentService, "bookAppointment")
      .mockResolvedValueOnce(SAMPLE_APPT);

    render(
      <AuthProvider bootstrapSession>
        <MemoryRouter initialEntries={["/doctors/doc-1"]}>
          <Routes>
            <Route path="/doctors/:id" element={<DoctorPublicProfilePage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByText("Indiranagar Heart Clinic")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Check Slots & Book" }));
    expect(await screen.findByRole("button", { name: "09:30–10:00" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "09:30–10:00" }));
    await user.type(screen.getByPlaceholderText("Reason for visit (optional)"), "Chest tightness");
    await user.click(screen.getByRole("button", { name: "Confirm Booking" }));

    expect(
      await screen.findByText("Appointment Request Submitted (PENDING)"),
    ).toBeInTheDocument();
    expect(bookSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        chamber_id: "ch-1",
        slot_start: "2026-12-15T04:00:00Z",
        reason: "Chest tightness",
      }),
    );
  });

  it("PatientAppointmentsPage lists and cancels appointments", async () => {
    const user = userEvent.setup();
    vi.spyOn(appointmentService, "fetchPatientAppointments").mockResolvedValueOnce({
      items: [SAMPLE_APPT],
      page: 1,
      limit: 50,
      total: 1,
    });
    vi.spyOn(appointmentService, "cancelAppointment").mockResolvedValueOnce({
      ...SAMPLE_APPT,
      status: "CANCELLED",
      cancellation_reason: "Travel plans changed",
    });

    render(
      <MemoryRouter>
        <PatientAppointmentsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Dr. Priya Nair")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel Appointment" }));
    await user.type(screen.getByPlaceholderText("Schedule conflict"), "Travel plans changed");
    await user.click(screen.getByRole("button", { name: "Confirm Cancellation" }));

    expect(await screen.findByText("CANCELLED")).toBeInTheDocument();
  });

  it("DoctorSchedulesPage creates weekly schedule rules and toggles slot availability", async () => {
    const user = userEvent.setup();
    vi.spyOn(chamberService, "fetchMyChambers").mockResolvedValueOnce([
      {
        id: "ch-1",
        doctor_id: "doc-1",
        name: "Indiranagar Heart Clinic",
        address_line1: "100 Feet Road",
        address_line2: null,
        city: "Bengaluru",
        postal_code: "560038",
        lat: 12.9784,
        lng: 77.6408,
        phone: "+919800000111",
        consultation_fee: "700.00",
        currency: "INR",
        timezone: "Asia/Kolkata",
        slot_duration_minutes: 30,
        notes: null,
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ]);
    vi.spyOn(schedulingService, "fetchMyLeaves").mockResolvedValueOnce([]);
    vi.spyOn(schedulingService, "fetchChamberSchedules").mockResolvedValue([]);
    vi.spyOn(schedulingService, "fetchChamberAvailability").mockResolvedValue({
      chamber_id: "ch-1",
      timezone: "Asia/Kolkata",
      slot_duration_minutes: 30,
      days: [
        {
          date: "2026-12-15",
          weekday: 1,
          is_on_leave: false,
          slots: [
            {
              slot_id: null,
              slot_start: "2026-12-15T04:00:00Z",
              slot_end: "2026-12-15T04:30:00Z",
              local_start: "09:30",
              local_end: "10:00",
              status: "AVAILABLE",
            },
          ],
        },
      ],
    });
    const createSchedSpy = vi.spyOn(schedulingService, "createChamberSchedule").mockResolvedValueOnce({
      id: "sch-1",
      chamber_id: "ch-1",
      weekday: 0,
      open_time: "09:00:00",
      close_time: "13:00:00",
      slot_duration_override_minutes: null,
      is_active: true,
      created_at: new Date().toISOString(),
      breaks: [],
    });
    const closeSlotSpy = vi.spyOn(schedulingService, "closeChamberSlot").mockResolvedValueOnce({
      id: "sl-closed",
      chamber_id: "ch-1",
      slot_start: "2026-12-15T04:00:00Z",
      slot_end: "2026-12-15T04:30:00Z",
      status: "CLOSED",
      updated_at: new Date().toISOString(),
    });

    render(
      <MemoryRouter>
        <DoctorSchedulesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Add Weekly Schedule")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save Schedule Rule" }));
    await waitFor(() => expect(createSchedSpy).toHaveBeenCalledTimes(1));

    await user.click(screen.getByRole("button", { name: "09:30–10:00 (AVAILABLE)" }));
    await waitFor(() => expect(closeSlotSpy).toHaveBeenCalledTimes(1));
  });

  it("DoctorAppointmentsPage confirms appointments and DoctorDashboardPage omits earnings", async () => {
    const user = userEvent.setup();
    vi.spyOn(appointmentService, "fetchDoctorAppointments").mockResolvedValueOnce({
      items: [SAMPLE_APPT],
      page: 1,
      limit: 50,
      total: 1,
    });
    vi.spyOn(appointmentService, "confirmAppointment").mockResolvedValueOnce({
      ...SAMPLE_APPT,
      status: "CONFIRMED",
    });

    const { unmount } = render(
      <MemoryRouter>
        <DoctorAppointmentsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Asha Verma")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("CONFIRMED")).toBeInTheDocument();
    unmount();

    vi.spyOn(appointmentService, "fetchDoctorDashboard").mockResolvedValueOnce({
      today: [],
      pending: [SAMPLE_APPT],
      upcoming: [SAMPLE_APPT],
      counts: {
        today_count: 1,
        pending_count: 1,
        upcoming_count: 2,
        total_completed: 4,
        total_patients: 6,
      },
      recent_activity: [],
    });

    render(
      <MemoryRouter>
        <DoctorDashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Total Patients")).toBeInTheDocument();
    expect(screen.queryByText(/earnings/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/revenue/i)).not.toBeInTheDocument();
  });
});
