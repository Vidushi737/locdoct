import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/context/AuthContext";
import { DoctorOnboardingPage } from "../src/pages/doctor/DoctorOnboardingPage";
import { PatientProfilePage } from "../src/pages/patient/PatientProfilePage";
import { DoctorPublicProfilePage } from "../src/pages/public/DoctorPublicProfilePage";
import * as doctorService from "../src/services/doctorService";
import * as patientService from "../src/services/patientService";

describe("LOCDOCT Phase 3 Patient & Doctor Profiles", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("loads PatientProfilePage and adds an allergy", async () => {
    const user = userEvent.setup();
    vi.spyOn(patientService, "fetchMyPatientProfile").mockResolvedValueOnce({
      id: "pat-1",
      user_id: "u-1",
      full_name: "Asha Verma",
      date_of_birth: "1994-05-12",
      gender: "Female",
      blood_group: "O+",
      address_line1: "42 MG Road",
      city: "Bengaluru",
      postal_code: "560001",
      lat: 12.9716,
      lng: 77.5946,
      medical_history_summary: null,
      allergies: [],
      emergency_contacts: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    vi.spyOn(patientService, "addPatientAllergy").mockResolvedValueOnce({
      id: "al-1",
      allergen: "Penicillin",
      reaction: "Hives",
      severity: "SEVERE",
      created_at: new Date().toISOString(),
    });

    render(
      <AuthProvider bootstrapSession={false}>
        <MemoryRouter>
          <PatientProfilePage />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByDisplayValue("Asha Verma")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Allergen"), "Penicillin");
    await user.type(screen.getByLabelText("Reaction"), "Hives");
    await user.selectOptions(screen.getByLabelText("Severity"), "SEVERE");
    await user.click(screen.getByRole("button", { name: "Add Allergy" }));

    expect(await screen.findByText("Penicillin")).toBeInTheDocument();
  });

  it("displays Doctor verification banner and submits verification", async () => {
    const user = userEvent.setup();
    vi.spyOn(doctorService, "fetchMyDoctorProfile").mockResolvedValueOnce({
      id: "doc-1",
      user_id: "u-doc-1",
      full_name: "Dr. Meera Nair",
      specialization: "General Medicine",
      registration_number: "KMC-998877",
      registration_council: "Karnataka Medical Council",
      experience_years: 9,
      bio: "Family doctor",
      photo_file_id: null,
      photo_url: null,
      verification_status: "REJECTED",
      is_verified: false,
      verified_at: null,
      verification_notes: "Upload clearer registration PDF",
      qualifications: [],
      verification_documents: [
        {
          id: "vd-1",
          file_id: "sf-1",
          document_type: "MEDICAL_REGISTRATION",
          original_filename: "kmc.pdf",
          mime_type: "application/pdf",
          size_bytes: 1200,
          submitted_at: new Date().toISOString(),
        },
      ],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    vi.spyOn(doctorService, "submitDoctorVerification").mockResolvedValueOnce({
      doctor_id: "doc-1",
      verification_status: "PENDING",
      is_verified: false,
      verified_at: null,
      verification_notes: null,
    });

    render(
      <AuthProvider bootstrapSession={false}>
        <MemoryRouter>
          <DoctorOnboardingPage />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole("status")).toHaveTextContent("Verification Rejected");
    expect(screen.getByRole("status")).toHaveTextContent("Upload clearer registration PDF");

    await user.click(screen.getByRole("button", { name: "Submit for Verification" }));

    await waitFor(() => {
      expect(screen.getByText("Verification Pending")).toBeInTheDocument();
    });
  });

  it("DoctorPublicProfilePage renders Unverified badge when not verified", async () => {
    vi.spyOn(doctorService, "fetchPublicDoctorProfile").mockResolvedValueOnce({
      id: "doc-1",
      full_name: "Dr. Meera Nair",
      specialization: "General Medicine",
      registration_council: "Karnataka Medical Council",
      experience_years: 9,
      bio: "Local clinic",
      photo_url: null,
      verification_status: "PENDING",
      is_verified: false,
      qualifications: [
        {
          id: "q-1",
          degree: "MBBS",
          institution: "BMCRI",
          completion_year: 2015,
          created_at: new Date().toISOString(),
        },
      ],
      chambers: [],
    });

    render(
      <MemoryRouter initialEntries={["/doctors/doc-1"]}>
        <Routes>
          <Route path="/doctors/:id" element={<DoctorPublicProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Dr. Meera Nair" })).toBeInTheDocument();
    expect(screen.getByText("Unverified")).toBeInTheDocument();
    expect(screen.getByText("MBBS")).toBeInTheDocument();
  });
});
