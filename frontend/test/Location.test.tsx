import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/context/AuthContext";
import { PhotonAutocompleteInput } from "../src/components/location/PhotonAutocompleteInput";
import { DoctorAppointmentsPage } from "../src/pages/doctor/DoctorAppointmentsPage";
import { PatientAppointmentsPage } from "../src/pages/patient/PatientAppointmentsPage";
import { RegisterDoctorPage } from "../src/pages/public/RegisterDoctorPage";
import { DoctorPublicProfilePage } from "../src/pages/public/DoctorPublicProfilePage";
import { DoctorSearchPage } from "../src/pages/public/DoctorSearchPage";
import * as appointmentService from "../src/services/appointmentService";
import * as authService from "../src/services/authService";
import * as doctorService from "../src/services/doctorService";
import * as locationService from "../src/services/locationService";
import type { DoctorSearchItem, PaginatedDoctorSearch } from "../src/types/api";

function doctorSearchItem(id: string, name: string): DoctorSearchItem {
  return {
    id,
    full_name: name,
    specialization: "General Medicine",
    experience_years: 5,
    photo_url: null,
    verification_status: "VERIFIED",
    is_verified: true,
    min_fee: "500.00",
    max_fee: "500.00",
    currency: "INR",
    distance_km: 1.2,
    qualifications: [],
    today_slots_count: 2,
    today_next_slot: null,
    next_available_slot: null,
    chambers: [],
  };
}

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

  it("DoctorSearchPage still searches with GPS coordinates when reverse geocoding fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(locationService, "detectBrowserLocation").mockResolvedValueOnce({
      lat: 12.9716,
      lng: 77.5946,
    });
    vi.spyOn(locationService, "reverseGeocode").mockRejectedValueOnce(
      new Error("Photon is temporarily unavailable"),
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
      await screen.findByText(/Detected 12\.9716, 77\.5946/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Could not get browser location/i)).not.toBeInTheDocument();
    expect(searchSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        lat: 12.9716,
        lng: 77.5946,
        radius_km: 10,
      }),
    );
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

  it("PhotonAutocompleteInput triggers at 2+ chars after ~300ms debounce and ignores stale out-of-order responses", async () => {
    vi.useFakeTimers();
    try {
      let resolveFirst!: (val: Awaited<ReturnType<typeof locationService.searchPlaces>>) => void;
      const firstPromise = new Promise<Awaited<ReturnType<typeof locationService.searchPlaces>>>(
        (res) => {
          resolveFirst = res;
        },
      );
      const searchPlacesSpy = vi
        .spyOn(locationService, "searchPlaces")
        .mockImplementationOnce(() => firstPromise)
        .mockResolvedValueOnce({
          source: "photon",
          cached: false,
          degraded: false,
          attribution: "OpenStreetMap contributors via Photon",
          items: [
            {
              osm_place_id: "N:2",
              label: "Bengaluru",
              formatted_address: "Bengaluru, Karnataka, India",
              name: "Bengaluru",
              street: null,
              locality: "Bengaluru",
              city: "Bengaluru",
              state: "Karnataka",
              postal_code: "560001",
              country: "India",
              lat: 12.9716,
              lng: 77.5946,
            },
          ],
        });

      const onSelect = vi.fn();
      const onChange = vi.fn();
      const { rerender } = render(
        <PhotonAutocompleteInput
          id="ac-test"
          label="Location"
          value="B"
          onChange={onChange}
          onSelect={onSelect}
        />,
      );

      // 1 char must NOT trigger Photon
      vi.advanceTimersByTime(350);
      expect(searchPlacesSpy).not.toHaveBeenCalled();

      // 2 chars triggers after 300ms debounce
      rerender(
        <PhotonAutocompleteInput
          id="ac-test"
          label="Location"
          value="Be"
          onChange={onChange}
          onSelect={onSelect}
        />,
      );
      await vi.advanceTimersByTimeAsync(310);
      expect(searchPlacesSpy).toHaveBeenCalledTimes(1);

      // Newer query fires & finishes first
      rerender(
        <PhotonAutocompleteInput
          id="ac-test"
          label="Location"
          value="Bengaluru"
          onChange={onChange}
          onSelect={onSelect}
        />,
      );
      await vi.advanceTimersByTimeAsync(310);
      expect(searchPlacesSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByRole("option", { name: /Bengaluru/i })).toBeInTheDocument();

      // Late resolution of first ("Be") response must NOT overwrite "Bengaluru"
      resolveFirst({
        source: "photon",
        cached: false,
        degraded: false,
        attribution: "OpenStreetMap contributors via Photon",
        items: [
          {
            osm_place_id: "N:1",
            label: "Stale Old Result",
            formatted_address: "Stale Old Result, Elsewhere",
            name: "Stale Old Result",
            street: null,
            locality: null,
            city: null,
            state: null,
            postal_code: null,
            country: null,
            lat: 1,
            lng: 1,
          },
        ],
      });
      await Promise.resolve();
      expect(screen.queryByText(/Stale Old Result/i)).not.toBeInTheDocument();
      expect(screen.getByRole("option", { name: /Bengaluru/i })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("DoctorSearchPage displays External OSM clinics as 'Not registered on LocDoct' with Directions only (no booking button)", async () => {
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
        formatted_address: "MG Road, Bengaluru",
        name: "MG Road",
        street: null,
        locality: "MG Road",
        city: "Bengaluru",
        state: "Karnataka",
        postal_code: null,
        country: "India",
        lat: 12.9716,
        lng: 77.5946,
      },
    });
    vi.spyOn(doctorService, "searchDoctors").mockResolvedValue({
      items: [],
      page: 1,
      limit: 10,
      total: 0,
    });
    vi.spyOn(locationService, "fetchExternalClinics").mockResolvedValueOnce({
      source: "overpass",
      cached: false,
      degraded: false,
      attribution: "OpenStreetMap contributors via Overpass API",
      items: [
        {
          osm_id: "node:9901",
          name: "Metro Local Polyclinic",
          category: "Clinic",
          specialty: "General Practice",
          address: "Church Street, Bengaluru",
          phone: null,
          opening_hours: "Mo-Sa 09:00-18:00",
          lat: 12.974,
          lng: 77.603,
          distance_km: 0.9,
          registered: false,
          notice: "Not registered on LocDoct",
        },
      ],
    });

    render(
      <MemoryRouter>
        <DoctorSearchPage />
      </MemoryRouter>,
    );

    await screen.findByText(/No doctors matched your current filters/i);
    await user.click(screen.getByRole("button", { name: /Use My Current Location/i }));

    expect(await screen.findByText("Metro Local Polyclinic")).toBeInTheDocument();
    expect(screen.getAllByText(/Not registered on LocDoct/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole("button", { name: /Book Appointment/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Book Appointment/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Directions/i })).toBeInTheDocument();
  });

  it("DoctorSearchPage ignores out-of-order responses when filters change quickly", async () => {
    let resolveOlder!: (value: PaginatedDoctorSearch) => void;
    const olderResponse = new Promise<PaginatedDoctorSearch>((resolve) => {
      resolveOlder = resolve;
    });
    const searchSpy = vi
      .spyOn(doctorService, "searchDoctors")
      .mockImplementationOnce(() => olderResponse)
      .mockResolvedValueOnce({
        items: [doctorSearchItem("doc-newest", "Dr. Newest Result")],
        page: 1,
        limit: 10,
        total: 1,
      });

    render(
      <MemoryRouter>
        <DoctorSearchPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(searchSpy).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Available today" }));
    await waitFor(() => expect(searchSpy).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Dr. Newest Result")).toBeInTheDocument();

    resolveOlder({
      items: [doctorSearchItem("doc-stale", "Dr. Stale Result")],
      page: 1,
      limit: 10,
      total: 1,
    });

    await waitFor(() => {
      expect(screen.queryByText("Dr. Stale Result")).not.toBeInTheDocument();
    });
    expect(screen.getByText("Dr. Newest Result")).toBeInTheDocument();
  });

  it("DoctorAppointmentsPage renders daily time-slot schedule and PatientAppointmentsPage categorizes appointments", async () => {
    vi.spyOn(appointmentService, "fetchDoctorDailySchedule").mockResolvedValueOnce({
      date: "2026-12-10",
      doctor_name: "Dr. Rahul Sharma",
      chamber_id: null,
      summary: {
        date: "2026-12-10",
        total_appointments: 1,
        confirmed_count: 1,
        pending_count: 0,
        completed_count: 0,
        cancelled_count: 0,
        available_slots_count: 1,
      },
      entries: [
        {
          slot_start: "2026-12-10T03:30:00Z",
          slot_end: "2026-12-10T04:00:00Z",
          local_start: "09:00",
          local_end: "09:30",
          chamber_id: "ch-1",
          chamber_name: "Sharma Clinic",
          entry_status: "CONFIRMED",
          appointment: {
            id: "appt-daily-1",
            patient_id: "pat-1",
            doctor_id: "doc-1",
            chamber_id: "ch-1",
            slot_id: "slot-1",
            slot_start: "2026-12-10T03:30:00Z",
            slot_end: "2026-12-10T04:00:00Z",
            status: "CONFIRMED",
            reason: "Fever check",
            cancellation_reason: null,
            doctor_notes: "Check temp",
            chamber_name: "Sharma Clinic",
            chamber_city: "Kolkata",
            chamber_timezone: "Asia/Kolkata",
            doctor_name: "Dr. Rahul Sharma",
            doctor_specialization: "General Medicine",
            patient_name: "Aditi Sharma",
            created_at: "2026-12-09T10:00:00Z",
            updated_at: "2026-12-09T10:00:00Z",
          },
        },
        {
          slot_start: "2026-12-10T04:00:00Z",
          slot_end: "2026-12-10T04:30:00Z",
          local_start: "09:30",
          local_end: "10:00",
          chamber_id: "ch-1",
          chamber_name: "Sharma Clinic",
          entry_status: "AVAILABLE",
          appointment: null,
        },
      ],
    });
    vi.spyOn(appointmentService, "fetchDoctorAppointments").mockResolvedValueOnce({
      items: [],
      page: 1,
      limit: 50,
      total: 0,
    });

    const { unmount } = render(
      <MemoryRouter>
        <DoctorAppointmentsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Aditi Sharma")).toBeInTheDocument();
    expect(screen.getByText("09:00 – 09:30")).toBeInTheDocument();
    expect(screen.getByText("Bookable")).toBeInTheDocument();
    unmount();

    const futureDate = new Date(Date.now() + 86400000 * 3).toISOString();
    const pastDate = new Date(Date.now() - 86400000 * 3).toISOString();
    vi.spyOn(appointmentService, "fetchPatientAppointments").mockResolvedValueOnce({
      items: [
        {
          id: "p-appt-1",
          patient_id: "pat-1",
          doctor_id: "doc-1",
          chamber_id: "ch-1",
          slot_id: "s-1",
          slot_start: futureDate,
          slot_end: futureDate,
          status: "CONFIRMED",
          reason: "Consultation",
          cancellation_reason: null,
          chamber_name: "City Care",
          chamber_city: "Bengaluru",
          chamber_timezone: "Asia/Kolkata",
          doctor_name: "Dr. Future",
          doctor_specialization: "Cardiology",
          patient_name: "Aditi",
          created_at: pastDate,
          updated_at: pastDate,
        },
        {
          id: "p-appt-2",
          patient_id: "pat-1",
          doctor_id: "doc-2",
          chamber_id: "ch-2",
          slot_id: "s-2",
          slot_start: pastDate,
          slot_end: pastDate,
          status: "COMPLETED",
          reason: null,
          cancellation_reason: null,
          chamber_name: "Wellness",
          chamber_city: "Pune",
          chamber_timezone: "Asia/Kolkata",
          doctor_name: "Dr. Past",
          doctor_specialization: "ENT",
          patient_name: "Aditi",
          created_at: pastDate,
          updated_at: pastDate,
        },
      ],
      page: 1,
      limit: 50,
      total: 2,
    });

    render(
      <MemoryRouter>
        <PatientAppointmentsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Upcoming Appointments")).toBeInTheDocument();
    expect(screen.getByText("Past Appointments")).toBeInTheDocument();
    expect(screen.getByText("Dr. Future")).toBeInTheDocument();
    expect(screen.getByText("Dr. Past")).toBeInTheDocument();
  });
});
