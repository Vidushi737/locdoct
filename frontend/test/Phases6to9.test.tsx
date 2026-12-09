import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthenticatedHeaderControls } from "../src/components/AuthenticatedHeaderControls";
import { AuthProvider } from "../src/context/AuthContext";
import { DoctorConsultationsPage } from "../src/pages/doctor/DoctorConsultationsPage";
import { DoctorPatientsPage } from "../src/pages/doctor/DoctorPatientsPage";
import { PatientMedicalRecordsPage } from "../src/pages/patient/PatientMedicalRecordsPage";
import { PatientPrescriptionsPage } from "../src/pages/patient/PatientPrescriptionsPage";
import { MedFindPage } from "../src/pages/public/MedFindPage";
import { NotificationsPage } from "../src/pages/shared/NotificationsPage";
import * as appointmentService from "../src/services/appointmentService";
import * as authService from "../src/services/authService";
import * as clinicalService from "../src/services/clinicalService";
import * as medfindService from "../src/services/medfindService";
import * as notificationsService from "../src/services/notificationsService";

function renderWithQuery(ui: React.ReactElement, bootstrapSession = false) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider bootstrapSession={bootstrapSession}>
        <MemoryRouter>{ui}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("LOCDOCT Phases 6-9 Frontend Workflows", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("MedFindPage displays honest freshness badges, hides unconfirmed quantities on STALE, and submits digital enquiry", async () => {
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
    vi.spyOn(medfindService, "searchMedicines").mockResolvedValueOnce([
      {
        id: "med-1",
        category_id: null,
        brand_name: "Crocin 500",
        generic_name: "Paracetamol",
        strength: "500mg",
        dosage_form: "Tablet",
        manufacturer: "GSK",
        requires_prescription: false,
        schedule_class: null,
      },
    ]);
    vi.spyOn(medfindService, "getMedicineAvailability").mockResolvedValueOnce({
      medicine: {
        id: "med-1",
        category_id: null,
        brand_name: "Crocin 500",
        generic_name: "Paracetamol",
        strength: "500mg",
        dosage_form: "Tablet",
        manufacturer: "GSK",
        requires_prescription: false,
        schedule_class: null,
      },
      availability: [
        {
          pharmacy: {
            id: "pharm-1",
            name: "Indiranagar Pharmacy",
            address: "100 Feet Road",
            city: "Bengaluru",
            lat: 12.97,
            lng: 77.64,
            phone: "+918040001111",
            hours: {},
            verification_status: "VERIFIED",
            reservation_channel: "EMAIL_VERIFIED",
            distance_km: 1.2,
          },
          medicine_id: "med-1",
          freshness: "RECENTLY_CONFIRMED",
          quantity: 12,
          price: "32.00",
          source: "EMAIL_REPLY",
          last_confirmed_at: new Date().toISOString(),
          freshness_notice: "Confirmed 2h ago",
        },
        {
          pharmacy: {
            id: "pharm-2",
            name: "Koramangala Chemists",
            address: "80 Feet Road",
            city: "Bengaluru",
            lat: 12.93,
            lng: 77.62,
            phone: "+918040002222",
            hours: {},
            verification_status: "UNVERIFIED",
            reservation_channel: "PHONE_ONLY",
            distance_km: 3.4,
          },
          medicine_id: "med-1",
          freshness: "STALE",
          quantity: null,
          price: "30.00",
          source: "CSV_IMPORT",
          last_confirmed_at: null,
          freshness_notice: "Last confirmed 10 days ago; call pharmacy before visiting.",
        },
      ],
      same_generic_options: [
        {
          id: "med-2",
          brand_name: "Dolo 500",
          generic_name: "Paracetamol",
          strength: "500mg",
          dosage_form: "Tablet",
          requires_prescription: false,
          informational_note: "Same generic ingredient (not a pharmacist substitution).",
        },
      ],
    });
    vi.spyOn(medfindService, "listMedicineEnquiries").mockResolvedValue([]);
    const createEnquirySpy = vi.spyOn(medfindService, "createMedicineEnquiry").mockResolvedValueOnce({
      id: "enq-1",
      patient_id: "pat-1",
      pharmacy_id: "pharm-1",
      pharmacy_name: "Indiranagar Pharmacy",
      pharmacy_phone: "+918040001111",
      medicine_id: "med-1",
      medicine_name: "Crocin 500",
      prescription_id: null,
      requested_quantity: 1,
      status: "SENT",
      notes: null,
      has_reservation: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    renderWithQuery(<MedFindPage />, true);

    expect(await screen.findByText(/Crocin 500 Availability/i)).toBeInTheDocument();
    expect(screen.getByText("Recently confirmed")).toBeInTheDocument();
    expect(screen.getByText(/Qty confirmed: 12/i)).toBeInTheDocument();
    expect(screen.getByText("Stale stock data")).toBeInTheDocument();
    expect(screen.getByText(/Contact pharmacy directly/i)).toBeInTheDocument();
    expect(screen.getByText(/Dolo 500/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Send enquiry/i }));
    await waitFor(() => expect(createEnquirySpy).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText(/Enquiry SENT to Indiranagar Pharmacy\. Waiting for external confirmation\./i),
    ).toBeInTheDocument();
  });

  it("PatientPrescriptionsPage shows unverified doctor status, versions, and MedFind handoff", async () => {
    const user = userEvent.setup();
    vi.spyOn(clinicalService, "listPrescriptions").mockResolvedValueOnce([
      {
        id: "rx-1",
        consultation_id: "con-1",
        doctor_id: "doc-1",
        patient_id: "pat-1",
        doctor_name: "Priya Nair",
        doctor_specialization: "Cardiology",
        doctor_verification_status: "UNVERIFIED",
        patient_name: "Asha Verma",
        number: "RX-2026-0001",
        status: "AMENDED",
        version: 2,
        issued_at: new Date().toISOString(),
        cancelled_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        items: [
          {
            id: "item-1",
            prescription_id: "rx-1",
            medicine_id: null,
            medicine_name: "Atorvastatin",
            generic_name: "Atorvastatin",
            strength: "10mg",
            dosage_form: "Tablet",
            dosage: "1 tablet",
            frequency: "Once nightly",
            duration: "30 days",
            food_instruction: "AFTER_FOOD",
            instructions: null,
            sort_order: 0,
          },
        ],
      },
    ]);
    vi.spyOn(clinicalService, "listPrescriptionVersions").mockResolvedValueOnce([
      {
        id: "ver-2",
        prescription_id: "rx-1",
        version: 2,
        snapshot: {},
        created_by_user_id: "u-doc-1",
        reason: "Adjusted strength",
        created_at: new Date().toISOString(),
      },
    ]);

    renderWithQuery(<PatientPrescriptionsPage />);

    expect(await screen.findByText(/RX-2026-0001 · v2/i)).toBeInTheDocument();
    expect(screen.getByText(/Profile unverified/i)).toBeInTheDocument();
    const medfindLink = screen.getByRole("link", { name: /Find these medicines/i });
    expect(medfindLink).toHaveAttribute(
      "href",
      "/medfind?q=Atorvastatin&prescriptionId=rx-1",
    );

    await user.click(screen.getByRole("button", { name: /Version history/i }));
    expect(await screen.findByText(/Adjusted strength/i)).toBeInTheDocument();
  });

  it("PatientMedicalRecordsPage creates a record and renders access audit logs", async () => {
    const user = userEvent.setup();
    vi.spyOn(clinicalService, "listMedicalRecords")
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "rec-1",
          patient_id: "pat-1",
          record_type: "LAB_REPORT",
          title: "Complete Blood Count",
          description: "Annual panel",
          recorded_by_user_id: "u-pat-1",
          source: "PATIENT_UPLOAD",
          is_private: true,
          shared_with_doctor_ids: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          files: [],
        },
      ]);
    vi.spyOn(clinicalService, "listMedicalRecordAccessLogs").mockResolvedValueOnce([
      {
        id: "log-1",
        record_id: "rec-1",
        record_title: "Complete Blood Count",
        file_id: null,
        accessor_user_id: "u-doc-1",
        accessor_email: "dr.nair@example.com",
        accessor_role: "DOCTOR",
        action: "VIEW",
        ip_address: "127.0.0.1",
        accessed_at: new Date().toISOString(),
      },
    ]);
    const createSpy = vi.spyOn(clinicalService, "createMedicalRecord").mockResolvedValueOnce({
      id: "rec-1",
      patient_id: "pat-1",
      record_type: "LAB_REPORT",
      title: "Complete Blood Count",
      description: "Annual panel",
      recorded_by_user_id: "u-pat-1",
      source: "PATIENT_UPLOAD",
      is_private: true,
      shared_with_doctor_ids: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      files: [],
    });

    renderWithQuery(<PatientMedicalRecordsPage />);

    await user.type(screen.getByLabelText("Record title"), "Complete Blood Count");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Add record/i }));

    await waitFor(() => expect(createSpy).toHaveBeenCalled());
    expect(createSpy.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        title: "Complete Blood Count",
        is_private: true,
      }),
    );
    expect(await screen.findByText(/dr\.nair@example\.com/i)).toBeInTheDocument();
  });

  it("DoctorConsultationsPage saves a consultation and issues a prescription", async () => {
    const user = userEvent.setup();
    vi.spyOn(appointmentService, "fetchDoctorAppointments").mockResolvedValue({
      items: [
        {
          id: "appt-1",
          patient_id: "pat-1",
          doctor_id: "doc-1",
          chamber_id: "ch-1",
          slot_id: "sl-1",
          slot_start: "2026-12-15T04:00:00Z",
          slot_end: "2026-12-15T04:30:00Z",
          status: "CONFIRMED",
          reason: "Fever",
          cancellation_reason: null,
          chamber_name: "Central Clinic",
          chamber_city: "Bengaluru",
          chamber_timezone: "Asia/Kolkata",
          doctor_name: "Dr. Priya Nair",
          doctor_specialization: "General",
          patient_name: "Asha Verma",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
      page: 1,
      limit: 50,
      total: 1,
    });
    vi.spyOn(clinicalService, "listPrescriptions").mockResolvedValue([]);
    vi.spyOn(medfindService, "searchMedicines").mockResolvedValue([]);
    vi.spyOn(clinicalService, "getAppointmentConsultation")
      .mockRejectedValueOnce(new Error("Not found"))
      .mockResolvedValue({
        id: "con-1",
        appointment_id: "appt-1",
        doctor_id: "doc-1",
        patient_id: "pat-1",
        chief_complaint: "High fever",
        symptoms: null,
        observations: null,
        notes: null,
        follow_up_recommendation: null,
        follow_up_date: null,
        consulted_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        diagnoses: [
          {
            id: "diag-1",
            consultation_id: "con-1",
            description: "Viral fever",
            icd10_code: null,
            diagnosis_type: "PRIMARY",
          },
        ],
      });
    const createConsultSpy = vi.spyOn(clinicalService, "createConsultation").mockResolvedValueOnce({
      id: "con-1",
      appointment_id: "appt-1",
      doctor_id: "doc-1",
      patient_id: "pat-1",
      chief_complaint: "High fever",
      symptoms: null,
      observations: null,
      notes: null,
      follow_up_recommendation: null,
      follow_up_date: null,
      consulted_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      diagnoses: [],
    });
    const draftSpy = vi.spyOn(clinicalService, "createDraftPrescription").mockResolvedValueOnce({
      id: "rx-1",
      consultation_id: "con-1",
      doctor_id: "doc-1",
      patient_id: "pat-1",
      doctor_name: "Priya Nair",
      doctor_specialization: "General",
      doctor_verification_status: "VERIFIED",
      patient_name: "Asha Verma",
      number: "RX-2026-0002",
      status: "DRAFT",
      version: 1,
      issued_at: null,
      cancelled_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      items: [],
    });
    const issueSpy = vi.spyOn(clinicalService, "issuePrescription").mockResolvedValueOnce({
      id: "rx-1",
      consultation_id: "con-1",
      doctor_id: "doc-1",
      patient_id: "pat-1",
      doctor_name: "Priya Nair",
      doctor_specialization: "General",
      doctor_verification_status: "VERIFIED",
      patient_name: "Asha Verma",
      number: "RX-2026-0002",
      status: "ISSUED",
      version: 1,
      issued_at: new Date().toISOString(),
      cancelled_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      items: [],
    });

    renderWithQuery(<DoctorConsultationsPage />);

    const select = await screen.findByLabelText("Select Confirmed / Completed Appointment");
    await screen.findByRole("option", { name: /Asha Verma/i });
    await user.selectOptions(select, "appt-1");

    await user.type(screen.getByPlaceholderText("Chief complaint"), "High fever");
    await user.type(screen.getByPlaceholderText(/Primary diagnosis/i), "Viral fever");
    await user.click(screen.getByRole("button", { name: /Save Consultation/i }));

    await waitFor(() => expect(createConsultSpy).toHaveBeenCalledTimes(1));

    const medInput = await screen.findByPlaceholderText(/Medicine name/i);
    await user.type(medInput, "Paracetamol");
    await user.click(screen.getByRole("button", { name: /Issue Prescription/i }));

    await waitFor(() => expect(draftSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(issueSpy).toHaveBeenCalled());
    expect(issueSpy.mock.calls[0][0]).toBe("rx-1");
  });

  it("DoctorPatientsPage renders relationship-scoped patient clinical summary", async () => {
    vi.spyOn(clinicalService, "listDoctorPatients").mockResolvedValueOnce([
      {
        patient_id: "pat-1",
        full_name: "Asha Verma",
        gender: "FEMALE",
        blood_group: "O+",
        last_appointment_at: new Date().toISOString(),
      },
    ]);
    vi.spyOn(clinicalService, "getDoctorPatientSummary").mockResolvedValueOnce({
      patient_id: "pat-1",
      full_name: "Asha Verma",
      date_of_birth: "1992-05-01",
      gender: "FEMALE",
      blood_group: "O+",
      medical_history_summary: "Mild seasonal asthma",
      allergies: [{ allergen: "Penicillin", reaction: "Rash", severity: "HIGH" }],
      consultation_count: 2,
      prescription_count: 1,
      accessible_records: [],
    });

    renderWithQuery(<DoctorPatientsPage />);

    expect(await screen.findByText(/Consultations: 2 · Prescriptions: 1/i)).toBeInTheDocument();
    expect(screen.getByText("Penicillin")).toBeInTheDocument();
  });

  it("NotificationsPage marks items read and AuthenticatedHeaderControls renders unread bell", async () => {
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
    vi.spyOn(notificationsService, "getUnreadNotificationCount").mockResolvedValueOnce(3);
    vi.spyOn(notificationsService, "listNotifications").mockResolvedValue([
      {
        id: "notif-1",
        user_id: "u-pat-1",
        event_type: "PrescriptionIssued",
        title: "Prescription issued",
        body: "Dr. Priya Nair issued RX-2026-0001.",
        data: {},
        read_at: null,
        created_at: new Date().toISOString(),
      },
    ]);
    const markReadSpy = vi
      .spyOn(notificationsService, "markNotificationRead")
      .mockResolvedValueOnce({
        id: "notif-1",
        user_id: "u-pat-1",
        event_type: "PrescriptionIssued",
        title: "Prescription issued",
        body: "Dr. Priya Nair issued RX-2026-0001.",
        data: {},
        read_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      });

    renderWithQuery(
      <>
        <AuthenticatedHeaderControls />
        <NotificationsPage />
      </>,
      true,
    );

    expect(
      await screen.findByRole("link", { name: "Notifications (3 unread)" }),
    ).toHaveAttribute("href", "/patient/notifications");
    expect(await screen.findByText("Prescription issued")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Mark read" }));
    await waitFor(() => expect(markReadSpy).toHaveBeenCalled());
    expect(markReadSpy.mock.calls[0][0]).toBe("notif-1");
  });
});
