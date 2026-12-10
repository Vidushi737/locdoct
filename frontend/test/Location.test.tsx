import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/context/AuthContext";
import { RegisterDoctorPage } from "../src/pages/public/RegisterDoctorPage";
import { DoctorPublicProfilePage } from "../src/pages/public/DoctorPublicProfilePage";
import { DoctorSearchPage } from "../src/pages/public/DoctorSearchPage";
import * as authService from "../src/services/authService";
import * as doctorService from "../src/services/doctorService";
import * as locationService from "../src/services/locationService";

describe("LOCDOCT Zero-Cost OpenStreetMap + Leaflet + Photon Location System", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    locationService.clearLocationClientCache();
  });

  it("DoctorSearchPage detects browser location, reverse-geocodes area, supports 2/5/10/25/50 km radii, and switches Map/List views", async () => {
    const user = userEvent.setup();
    vi.spyOn(locationService, "detectBrowserLocation").mockResolvedValueOnce({
      lat: 12.9716,
      lng: 77.5946,
    });
    vi.spyOn(locationService, "reverseGeocode").mockResolvedValueOnce({
      lat: 12.9716,
      lng: 77.5946,
      source: "photon",
      cached: false,
      degraded: false,
      attribution: "OpenStreetMap contributors via Photon",
      place: {
        osm_place_id: "N:101",
        label: "MG Road",
        formatted_address: "MG Road, Bengaluru, Karnataka, India",
        name: "MG Road",
        street: "MG Road",
        locality: "Shanthala Nagar",
        city: "Bengaluru",
        state: "Karnataka",
        postal_code: "560001",
        country: "India",
        lat: 12.9716,
        lng: 77.5946,
      },
    });

    const searchSpy = vi.spyOn(doctorService, "searchDoctors").mockResolvedValue({
      items: [
        {
          id: "doc-osm-1",
          full_name: "Dr. Aditi Sharma",
          specialization: "General Medicine",
          experience_years: 9,
          photo_url: null,
          verification_status: "VERIFIED",
          is_verified: true,
          min_fee: "500.00",
          max_fee: "500.00",
          currency: "INR",
          distance_km: 1.4,
          next_available_slot: null,
          chambers: [
            {
              id: "ch-osm-1",
              name: "Indiranagar Clinic",
              address_line1: "100 Feet Road",
              address_line2: null,
              city: "Bengaluru",
              postal_code: "560038",
              formatted_address: "100 Feet Road, Indiranagar, Bengaluru",
              lat: 12.9784,
              lng: 77.6408,
              phone: "+919800000111",
              consultation_fee: "500.00",
              currency: "INR",
              timezone: "Asia/Kolkata",
              slot_duration_minutes: 15,
              notes: null,
              is_active: true,
              distance_km: 1.4,
            },
          ],
        },
      ],
      page: 1,
      limit: 10,
      total: 1,
    });

    render(
      <MemoryRouter>
        <DoctorSearchPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Dr. Aditi Sharma")).toBeInTheDocument();

    // Detect current location
    await user.click(screen.getByRole("button", { name: /Use My Current Location/i }));

    await waitFor(() => {
      expect(screen.getAllByText(/Shanthala Nagar, Bengaluru, Karnataka/i).length).toBeGreaterThan(0);
      expect(searchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          lat: 12.9716,
          lng: 77.5946,
          radius_km: 10,
        }),
      );
    });

    // Switch radius pill to 2 km
    await user.click(screen.getByRole("button", { name: "2 km" }));
    await waitFor(() => {
      expect(searchSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          lat: 12.9716,
          lng: 77.5946,
          radius_km: 2,
        }),
      );
    });

    // Switch to Map View and verify clinic marker popup/switcher works
    await user.click(screen.getByRole("button", { name: /Map View/i }));
    expect(await screen.findByLabelText("Doctors discovery OpenStreetMap view")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Directions" })).toHaveAttribute(
      "href",
      expect.stringContaining("openstreetmap.org/directions"),
    );
    expect(screen.getByRole("link", { name: "Directions" }).getAttribute("href")).not.toContain(
      "google.com",
    );
  });

  it("DoctorSearchPage handles geolocation permission denied gracefully and keeps manual search working", async () => {
    const user = userEvent.setup();
    vi.spyOn(locationService, "detectBrowserLocation").mockRejectedValueOnce(
      new Error("Location permission was denied. You can search manually or click the map."),
    );
    const searchSpy = vi.spyOn(doctorService, "searchDoctors").mockResolvedValue({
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

    await screen.findByText(/No doctors matched your current filters/i);
    await user.click(screen.getByRole("button", { name: /Use My Current Location/i }));
    expect(
      await screen.findByText(/Location permission was denied\. You can search manually/i),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText("City"), "Pune");
    await user.click(screen.getByRole("button", { name: "Search Doctors" }));
    await waitFor(() => {
      expect(searchSpy).toHaveBeenLastCalledWith(expect.objectContaining({ city: "Pune" }));
    });
  });

  it("RegisterDoctorPage integrates Photon autocomplete suggestions and submits full coordinates", async () => {
    const user = userEvent.setup();
    vi.spyOn(locationService, "searchPlaces").mockResolvedValueOnce({
      source: "photon",
      cached: false,
      degraded: false,
      attribution: "OpenStreetMap contributors via Photon",
      items: [
        {
          osm_place_id: "N:555",
          label: "Koramangala 4th Block",
          formatted_address: "Koramangala 4th Block, Bengaluru, Karnataka, 560034, India",
          name: "Koramangala 4th Block",
          street: "80 Feet Road",
          locality: "Koramangala",
          city: "Bengaluru",
          state: "Karnataka",
          postal_code: "560034",
          country: "India",
          lat: 12.9352,
          lng: 77.6245,
        },
      ],
    });
    const registerSpy = vi.spyOn(authService, "registerDoctor").mockResolvedValueOnce({
      access_token: "doc-tok",
      token_type: "bearer",
      expires_in: 900,
      user: {
        id: "u-doc-1",
        email: "doc.osm@example.com",
        phone: "+919876543210",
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
            <Route path="/doctor/dashboard" element={<p>Doctor Dashboard</p>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    await user.type(screen.getByLabelText("Full name"), "Dr. Sonal Kapoor");
    await user.type(screen.getByLabelText("Email address"), "doc.osm@example.com");
    await user.type(screen.getByLabelText("Phone number"), "+919876543210");
    await user.type(screen.getByLabelText("Password"), "Password123");
    await user.type(screen.getByLabelText("Confirm password"), "Password123");
    await user.type(screen.getByLabelText("Medical specialization"), "Cardiology");
    await user.type(screen.getByLabelText("Medical registration number"), "KMC-4455");
    await user.type(screen.getByLabelText("Clinic / chamber name"), "Koramangala Heart Clinic");

    const autocompleteInput = screen.getByLabelText("Find your clinic on OpenStreetMap");
    fireEvent.change(autocompleteInput, { target: { value: "Koramangala" } });

    const option = await screen.findByRole("option", { name: /Koramangala 4th Block/i });
    await user.click(option);

    expect(screen.getByText(/12\.93520, 77\.62450/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Register as Doctor" }));

    await waitFor(() => {
      expect(registerSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          clinic_name: "Koramangala Heart Clinic",
          clinic_locality: "Koramangala",
          clinic_city: "Bengaluru",
          clinic_state: "Karnataka",
          clinic_postal_code: "560034",
          clinic_country: "India",
          clinic_lat: 12.9352,
          clinic_lng: 77.6245,
          clinic_osm_place_id: "N:555",
        }),
      );
    });
  });

  it("DoctorPublicProfilePage embeds OpenStreetMap directions using exact saved coordinates", async () => {
    vi.spyOn(doctorService, "fetchPublicDoctorProfile").mockResolvedValueOnce({
      id: "doc-profile-1",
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
          id: "ch-profile-1",
          name: "Jayanagar Skin Center",
          address_line1: "4th Block",
          address_line2: null,
          city: "Bengaluru",
          postal_code: "560011",
          formatted_address: "4th Block, Jayanagar, Bengaluru",
          lat: 12.925,
          lng: 77.5938,
          phone: "+919800000199",
          consultation_fee: "650.00",
          currency: "INR",
          timezone: "Asia/Kolkata",
          slot_duration_minutes: 15,
          notes: null,
          is_active: true,
        },
      ],
    });

    render(
      <AuthProvider bootstrapSession={false}>
        <MemoryRouter initialEntries={["/doctors/doc-profile-1"]}>
          <Routes>
            <Route path="/doctors/:id" element={<DoctorPublicProfilePage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    const directions = await screen.findByRole("link", { name: /Get Directions/i });
    expect(directions.getAttribute("href")).toContain("12.925000");
    expect(directions.getAttribute("href")).toContain("77.593800");
    expect(directions.getAttribute("href")).toContain("openstreetmap.org/directions");
    expect(directions.getAttribute("href")).not.toContain("google.com");
  });
});
