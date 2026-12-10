import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { MapPinWrapper } from "../../components/MapPinWrapper";
import { useOptionalAuth } from "../../context/AuthContext";
import { bookAppointment } from "../../services/appointmentService";
import { fetchPublicDoctorProfile } from "../../services/doctorService";
import { fetchChamberAvailability } from "../../services/schedulingService";
import type {
  Appointment,
  AvailabilitySlot,
  DoctorPublicProfile,
  NormalizedApiError,
} from "../../types/api";

function defaultBookingDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function DoctorPublicProfilePage() {
  const { id } = useParams<{ id: string }>();
  const auth = useOptionalAuth();
  const [doctor, setDoctor] = useState<DoctorPublicProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [activeChamberId, setActiveChamberId] = useState<string | null>(null);
  const [bookingDate, setBookingDate] = useState<string>(defaultBookingDate());
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [isOnLeaveDay, setIsOnLeaveDay] = useState(false);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlot | null>(null);
  const [visitReason, setVisitReason] = useState("");
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookedAppointment, setBookedAppointment] = useState<Appointment | null>(null);
  const [submittingBooking, setSubmittingBooking] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchPublicDoctorProfile(id)
      .then((data) => {
        setDoctor(data);
        if (window.location.hash === "#book" && data.chambers.length > 0) {
          const firstChamberId = data.chambers[0].id;
          const day = defaultBookingDate();
          setActiveChamberId(firstChamberId);
          setBookingDate(day);
          void loadChamberSlots(firstChamberId, day);
        }
      })
      .catch((err) => setError((err as NormalizedApiError).message || "Doctor not found."))
      .finally(() => setLoading(false));
  }, [id]);

  const loadChamberSlots = async (chamberId: string, day: string) => {
    setLoadingSlots(true);
    setBookingError(null);
    setSelectedSlot(null);
    try {
      const avail = await fetchChamberAvailability(chamberId, day, day, false);
      const dayInfo = avail.days[0];
      setIsOnLeaveDay(Boolean(dayInfo?.is_on_leave));
      setSlots(dayInfo?.slots ?? []);
    } catch (err) {
      setBookingError((err as NormalizedApiError).message || "Could not load slot availability.");
      setSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  };

  const handleOpenBooking = (chamberId: string) => {
    const day = defaultBookingDate();
    setActiveChamberId(chamberId);
    setBookingDate(day);
    setBookedAppointment(null);
    setVisitReason("");
    void loadChamberSlots(chamberId, day);
  };

  const handleConfirmBooking = async () => {
    if (!activeChamberId || !selectedSlot) return;
    setSubmittingBooking(true);
    setBookingError(null);
    try {
      const created = await bookAppointment({
        chamber_id: activeChamberId,
        slot_start: selectedSlot.slot_start,
        slot_end: selectedSlot.slot_end,
        reason: visitReason,
      });
      setBookedAppointment(created);
      setSelectedSlot(null);
      await loadChamberSlots(activeChamberId, bookingDate);
    } catch (err) {
      setBookingError((err as NormalizedApiError).message || "Booking could not be completed.");
    } finally {
      setSubmittingBooking(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-600">Loading doctor profile...</p>;
  }
  if (error || !doctor) {
    return (
      <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-900">
        {error || "Doctor not found."}
      </div>
    );
  }

  return (
    <section className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          {doctor.photo_url && (
            <img
              src={doctor.photo_url}
              alt={doctor.full_name}
              className="h-16 w-16 rounded-full object-cover border border-slate-200"
            />
          )}
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{doctor.full_name}</h1>
            <p className="text-sm text-slate-600">
              {doctor.specialization || "General Practice"} • {doctor.experience_years} yrs experience
            </p>
            {doctor.registration_council && (
              <p className="text-xs text-slate-500">{doctor.registration_council}</p>
            )}
          </div>
        </div>
        <span
          className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
            doctor.is_verified
              ? "bg-emerald-100 text-emerald-800"
              : "bg-slate-100 text-slate-700"
          }`}
        >
          {doctor.is_verified ? "Verified Practitioner" : "Unverified"}
        </span>
      </div>

      {doctor.bio && <p className="text-sm text-slate-700">{doctor.bio}</p>}

      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Qualifications
        </h2>
        {doctor.qualifications.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No qualifications listed yet.</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm text-slate-700">
            {doctor.qualifications.map((q) => (
              <li key={q.id}>
                <strong>{q.degree}</strong> — {q.institution}
                {q.completion_year ? ` (${q.completion_year})` : ""}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Practice Chambers
        </h2>
        {doctor.chambers.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No active clinic chambers listed yet.</p>
        ) : (
          <div className="mt-3 space-y-3">
            {doctor.chambers.map((chamber) => (
              <div
                key={chamber.id}
                className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900">{chamber.name}</h3>
                  <span className="text-sm font-semibold text-slate-900">
                    {chamber.currency} {chamber.consultation_fee}
                  </span>
                </div>
                <p className="text-sm text-slate-600">
                  {chamber.address_line1}
                  {chamber.address_line2 ? `, ${chamber.address_line2}` : ""}, {chamber.city}{" "}
                  {chamber.postal_code}
                </p>
                <div className="flex flex-wrap gap-4 text-xs text-slate-500">
                  <span>Phone: {chamber.phone}</span>
                  <span>Slot length: {chamber.slot_duration_minutes} min</span>
                  <span>Timezone: {chamber.timezone}</span>
                </div>
                {chamber.notes && <p className="text-xs text-slate-600">{chamber.notes}</p>}
                <MapPinWrapper
                  lat={chamber.lat}
                  lng={chamber.lng}
                  label={chamber.name}
                  address={
                    chamber.formatted_address ??
                    `${chamber.address_line1}${chamber.address_line2 ? `, ${chamber.address_line2}` : ""}, ${chamber.city} ${chamber.postal_code}`
                  }
                />

                <div id={doctor.chambers[0]?.id === chamber.id ? "book" : undefined} className="pt-2">
                  <button
                    type="button"
                    onClick={() => handleOpenBooking(chamber.id)}
                    className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    {activeChamberId === chamber.id ? "Refresh Slots" : "Check Slots & Book"}
                  </button>
                </div>

                {activeChamberId === chamber.id && (
                  <div className="mt-3 rounded-lg border border-indigo-200 bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor={`book-date-${chamber.id}`}
                        className="text-xs font-semibold text-slate-900"
                      >
                        Select Date ({chamber.timezone})
                      </label>
                      <input
                        id={`book-date-${chamber.id}`}
                        type="date"
                        value={bookingDate}
                        onChange={(e) => {
                          setBookingDate(e.target.value);
                          void loadChamberSlots(chamber.id, e.target.value);
                        }}
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                      />
                    </div>

                    {bookingError && (
                      <div
                        role="alert"
                        className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
                      >
                        {bookingError}
                      </div>
                    )}

                    {bookedAppointment && (
                      <div
                        role="status"
                        className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950 space-y-1"
                      >
                        <p className="font-semibold">
                          {bookedAppointment.status === "CONFIRMED"
                            ? "Appointment Confirmed!"
                            : `Appointment Request Submitted (${bookedAppointment.status})`}
                        </p>
                        <p>
                          {new Date(bookedAppointment.slot_start).toLocaleString()} &rarr;{" "}
                          {new Date(bookedAppointment.slot_end).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}{" "}
                          &bull; {bookedAppointment.chamber_name}
                        </p>
                        {bookedAppointment.status === "PENDING" && bookedAppointment.expires_at && (
                          <p className="text-[11px] text-amber-800">
                            Slot temporarily held pending doctor confirmation until{" "}
                            {new Date(bookedAppointment.expires_at).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                            .
                          </p>
                        )}
                        <Link
                          to="/patient/appointments"
                          className="inline-block font-semibold text-emerald-800 underline"
                        >
                          View in My Appointments
                        </Link>
                      </div>
                    )}

                    {loadingSlots ? (
                      <p className="text-xs text-slate-600">Loading available slots...</p>
                    ) : isOnLeaveDay ? (
                      <p className="text-xs text-amber-800">
                        Doctor is on leave on {bookingDate}. Please choose another date.
                      </p>
                    ) : slots.length === 0 ? (
                      <p className="text-xs text-slate-600">
                        No open appointment slots available on {bookingDate}.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex flex-wrap gap-2">
                          {slots.map((slot) => (
                            <button
                              key={slot.slot_start}
                              type="button"
                              onClick={() => setSelectedSlot(slot)}
                              className={`rounded border px-3 py-1.5 text-xs font-medium ${
                                selectedSlot?.slot_start === slot.slot_start
                                  ? "border-indigo-700 bg-indigo-700 text-white"
                                  : "border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100"
                              }`}
                            >
                              {slot.local_start}–{slot.local_end}
                            </button>
                          ))}
                        </div>

                        {selectedSlot && (
                          <div className="rounded border border-slate-200 bg-slate-50 p-3 space-y-2">
                            <p className="text-xs font-medium text-slate-900">
                              Selected: {bookingDate} ({selectedSlot.local_start}–
                              {selectedSlot.local_end})
                            </p>
                            {!auth?.isAuthenticated ? (
                              <p className="text-xs text-slate-700">
                                <Link to="/login" className="font-semibold text-indigo-700 underline">
                                  Sign in as a Patient
                                </Link>{" "}
                                to confirm this booking.
                              </p>
                            ) : auth.user?.role !== "PATIENT" ? (
                              <p className="text-xs text-slate-600">
                                Signed in as Doctor. Switch to a Patient account to book.
                              </p>
                            ) : (
                              <>
                                <input
                                  type="text"
                                  value={visitReason}
                                  onChange={(e) => setVisitReason(e.target.value)}
                                  placeholder="Reason for visit (optional)"
                                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                />
                                <button
                                  type="button"
                                  disabled={submittingBooking}
                                  onClick={() => void handleConfirmBooking()}
                                  className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                                >
                                  {submittingBooking ? "Booking..." : "Confirm Booking"}
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
