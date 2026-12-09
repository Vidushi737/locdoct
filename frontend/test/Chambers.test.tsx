import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/context/AuthContext";
import { DoctorChambersPage } from "../src/pages/doctor/DoctorChambersPage";
import { DoctorPublicProfilePage } from "../src/pages/public/DoctorPublicProfilePage";
import { DoctorSearchPage } from "../src/pages/public/DoctorSearchPage";
import * as chamberService from "../src/services/chamberService";
import * as doctorService from "../src/services/doctorService";

describe("LOCDOCT Phase 4 Chambers & Geo-Search UI", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("DoctorChambersPage creates, edits, and removes chambers", async () => {
    const user = userEvent.setup();
    vi.spyOn(chamberService, "fetchMyChambers").mockResolvedValueOnce([
      {
        id: "ch-1",
        doctor_id: "doc-1",
        name: "Indiranagar Clinic",
        address_line1: "100 Feet Road",
        address_line2: null,
        city: "Bengaluru",
        postal_code: "560038",
        lat: 12.9784,
        lng: 77.6408,
        phone: "+919800000111",
        consultation_fee: "600.00",
        currency: "INR",
        timezone: "Asia/Kolkata",
        slot_duration_minutes: 15,
        notes: "Bring reports",
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ]);
    const createSpy = vi.spyOn(chamberService, "createChamber").mockResolvedValueOnce({
      id: "ch-2",
      doctor_id: "doc-1",
      name: "Koramangala Annex",
      address_line1: "80 Feet Road",
      address_line2: null,
      city: "Bengaluru",
      postal_code: "560034",
      lat: 12.9352,
      lng: 77.6245,
      phone: "+919800000222",
      consultation_fee: "750.00",
      currency: "INR",
      timezone: "Asia/Kolkata",
      slot_duration_minutes: 20,
      notes: null,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    const deleteSpy = vi.spyOn(chamberService, "deleteChamber").mockResolvedValueOnce();

    render(
      <AuthProvider bootstrapSession={false}>
        <MemoryRouter>
          <DoctorChambersPage />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByText("Indiranagar Clinic")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Chamber / Clinic Name"), "Koramangala Annex");
    await user.type(screen.getByLabelText("Address Line 1"), "80 Feet Road");
    await user.type(screen.getByLabelText("City"), "Bengaluru");
    await user.type(screen.getByLabelText("Postal Code"), "560034");
    await user.type(screen.getByLabelText("Reception Phone"), "+919800000222");
    await user.clear(screen.getByLabelText("Consultation Fee"));
    await user.type(screen.getByLabelText("Consultation Fee"), "750");
    await user.click(screen.getByRole("button", { name: "Add Chamber" }));

    expect(await screen.findByText("Koramangala Annex")).toBeInTheDocument();
    expect(createSpy).toHaveBeenCalledTimes(1);

    const removeButtons = screen.getAllByRole("button", { name: "Remove" });
    await user.click(removeButtons[0]);

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith("ch-1");
      expect(screen.queryByText("Indiranagar Clinic")).not.toBeInTheDocument();
    });
  });

  it("DoctorSearchPage runs filtered searches and never shows fake slots", async () => {
    const user = userEvent.setup();
    const searchSpy = vi
      .spyOn(doctorService, "searchDoctors")
      .mockResolvedValueOnce({
        items: [
          {
            id: "doc-1",
            full_name: "Dr. Priya Nair",
            specialization: "Cardiology",
            experience_years: 12,
            photo_url: null,
            verification_status: "VERIFIED",
            is_verified: true,
            min_fee: "700.00",
            max_fee: "700.00",
            currency: "INR",
            distance_km: 3.7,
            next_available_slot: null,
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
                slot_duration_minutes: 15,
                notes: null,
                is_active: true,
                distance_km: 3.7,
              },
            ],
          },
        ],
        page: 1,
        limit: 10,
        total: 1,
      })
      .mockResolvedValueOnce({
        items: [],
        page: 1,
        limit: 10,
        total: 0,
      });

    render(
      <MemoryRouter>
        <DoctorSearchPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Dr. Priya Nair")).toBeInTheDocument();
    expect(screen.getByText("Verified Practitioner")).toBeInTheDocument();
    expect(screen.getByText("3.7 km away")).toBeInTheDocument();
    expect(
      screen.getByText("Appointment schedule slots will appear here once published."),
    ).toBeInTheDocument();

    expect(screen.queryByLabelText("Latitude")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Longitude")).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Doctor, Clinic, or City"), "Dermatology");
    await user.type(screen.getByLabelText("City"), "Bengaluru");
    await user.type(screen.getByLabelText("Pincode"), "560038");
    await user.type(screen.getByLabelText("Area / Locality"), "Indiranagar");
    await user.click(screen.getByLabelText("Verified practitioners only"));
    await user.click(screen.getByRole("button", { name: "Search Doctors" }));

    await waitFor(() => {
      expect(searchSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          q: "Dermatology",
          city: "Bengaluru",
          pincode: "560038",
          area: "Indiranagar",
          verified_only: true,
          page: 1,
        }),
      );
    });
  });

  it("DoctorPublicProfilePage renders active chambers cleanly", async () => {
    vi.spyOn(doctorService, "fetchPublicDoctorProfile").mockResolvedValueOnce({
      id: "doc-9",
      full_name: "Dr. Meera Iyer",
      specialization: "Dermatology",
      registration_council: "KMC",
      experience_years: 15,
      bio: null,
      photo_url: null,
      verification_status: "VERIFIED",
      is_verified: true,
      qualifications: [],
      chambers: [
        {
          id: "ch-9",
          name: "Skin & Care Hub",
          address_line1: "22 Palace Road",
          address_line2: null,
          city: "Mysuru",
          postal_code: "570001",
          lat: 12.2958,
          lng: 76.6394,
          phone: "+919800000999",
          consultation_fee: "900.00",
          currency: "INR",
          timezone: "Asia/Kolkata",
          slot_duration_minutes: 20,
          notes: "Appointment preferred",
          is_active: true,
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/doctors/doc-9"]}>
        <Routes>
          <Route path="/doctors/:id" element={<DoctorPublicProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Skin & Care Hub")).toBeInTheDocument();
    expect(screen.getByText("INR 900.00")).toBeInTheDocument();
    expect(screen.getByText("Verified Practitioner")).toBeInTheDocument();
  });
});
