import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  cancelAppointment,
  fetchAppointmentDetail,
  fetchPatientAppointments,
  requestAppointmentReschedule,
} from "../../services/appointmentService";
import { fetchChamberAvailability } from "../../services/schedulingService";
import type {
  Appointment,
  AppointmentDetail,
  AvailabilitySlot,
  NormalizedApiError,
} from "../../types/api";

function statusBadgeClass(status: string): string {
  switch (status) {
    case "CONFIRMED":
      return "bg-emerald-100 text-emerald-800";
    case "PENDING":
      return "bg-amber-100 text-amber-800";
    case "COMPLETED":
      return "bg-indigo-100 text-indigo-800";
    case "REJECTED":
    case "CANCELLED":
    case "NO_SHOW":
      return "bg-slate-200 text-slate-700";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function localDateKey(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function categorizeAppointments(list: Appointment[]): {
  today: Appointment[];
  upcoming: Appointment[];
  past: Appointment[];
  cancelled: Appointment[];
} {
  const nowMs = Date.now();
  const today: Appointment[] = [];
  const upcoming: Appointment[] = [];
  const past: Appointment[] = [];
  const cancelled: Appointment[] = [];

  for (const appt of list) {
    if (appt.status === "CANCELLED" || appt.status === "REJECTED") {
      cancelled.push(appt);
      continue;
    }
    const todayInChamberTz = localDateKey(new Date(nowMs).toISOString(), appt.chamber_timezone);
    const apptDateInChamberTz = localDateKey(appt.slot_start, appt.chamber_timezone);
    const endMs = new Date(appt.slot_end).getTime();

    if (appt.status === "COMPLETED" || appt.status === "NO_SHOW" || endMs < nowMs) {
      if (apptDateInChamberTz === todayInChamberTz && (appt.status === "PENDING" || appt.status === "CONFIRMED")) {
        today.push(appt);
      } else {
        past.push(appt);
      }
      continue;
    }

    if (apptDateInChamberTz === todayInChamberTz) {
      today.push(appt);
    } else {
      upcoming.push(appt);
    }
  }

  const sortAsc = (a: Appointment, b: Appointment) =>
    new Date(a.slot_start).getTime() - new Date(b.slot_start).getTime();
  const sortDesc = (a: Appointment, b: Appointment) =>
    new Date(b.slot_start).getTime() - new Date(a.slot_start).getTime();

  today.sort(sortAsc);
  upcoming.sort(sortAsc);
  past.sort(sortDesc);
  cancelled.sort(sortDesc);

  return { today, upcoming, past, cancelled };
}

export function PatientAppointmentsPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [detailById, setDetailById] = useState<Record<string, AppointmentDetail>>({});
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const [reschedTarget, setReschedTarget] = useState<Appointment | null>(null);
  const [reschedDate, setReschedDate] = useState(todayIsoDate());
  const [reschedSlots, setReschedSlots] = useState<AvailabilitySlot[]>([]);
  const [selectedNewSlot, setSelectedNewSlot] = useState<AvailabilitySlot | null>(null);
  const [reschedReason, setReschedReason] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(false);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchPatientAppointments({
        status: statusFilter || undefined,
        limit: 50,
      });
      setAppointments(data.items);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to load appointments.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadAppointments();
  }, [loadAppointments]);

  const handleToggleHistory = async (appointmentId: string) => {
    if (detailById[appointmentId]) {
      setDetailById((prev) => {
        const next = { ...prev };
        delete next[appointmentId];
        return next;
      });
      return;
    }
    try {
      const detail = await fetchAppointmentDetail(appointmentId);
      setDetailById((prev) => ({ ...prev, [appointmentId]: detail }));
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not load appointment details.");
    }
  };

  const handleConfirmCancel = async (appointmentId: string) => {
    setFeedback(null);
    setErrorMessage(null);
    try {
      const updated = await cancelAppointment(appointmentId, cancelReason);
      setAppointments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setCancelTargetId(null);
      setCancelReason("");
      setFeedback("Appointment cancelled.");
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not cancel appointment.");
    }
  };

  const loadSlotsForReschedule = async (chamberId: string, day: string) => {
    setLoadingSlots(true);
    setSelectedNewSlot(null);
    try {
      const avail = await fetchChamberAvailability(chamberId, day, day, false);
      setReschedSlots(avail.days[0]?.slots ?? []);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not load open slots.");
      setReschedSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  };

  const handleOpenReschedule = (appt: Appointment) => {
    setReschedTarget(appt);
    setReschedReason("");
    const day = todayIsoDate();
    setReschedDate(day);
    void loadSlotsForReschedule(appt.chamber_id, day);
  };

  const handleSubmitRescheduleRequest = async () => {
    if (!reschedTarget || !selectedNewSlot) return;
    setFeedback(null);
    setErrorMessage(null);
    try {
      await requestAppointmentReschedule(reschedTarget.id, {
        proposed_slot_start: selectedNewSlot.slot_start,
        proposed_slot_end: selectedNewSlot.slot_end,
        reason: reschedReason.trim() || undefined,
      });
      setReschedTarget(null);
      setSelectedNewSlot(null);
      setFeedback("Reschedule request sent to the doctor.");
    } catch (err) {
      setErrorMessage(
        (err as NormalizedApiError).message || "Could not submit reschedule request.",
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Appointments</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track booking confirmations, view status history, cancel, or request a reschedule.
          </p>
        </div>
        <Link
          to="/doctors"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Book New Appointment
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="patient-appt-status" className="text-sm font-medium text-slate-700">
          Filter by Status
        </label>
        <select
          id="patient-appt-status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
        >
          <option value="">All</option>
          <option value="PENDING">Pending</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="REJECTED">Rejected</option>
          <option value="NO_SHOW">No Show</option>
        </select>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {feedback}
        </div>
      )}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {errorMessage}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">Loading appointments...</p>
          {[1, 2].map((idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-slate-100"
            />
          ))}
        </div>
      ) : appointments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          No appointments found. Find a verified doctor and choose an available chamber slot to book.
        </div>
      ) : (
        <div className="space-y-8">
          {(() => {
            const grouped = categorizeAppointments(appointments);
            const sections: Array<{ key: string; title: string; subtitle: string; items: Appointment[] }> = [
              {
                key: "today",
                title: "Today's Appointments",
                subtitle: "Scheduled consultations for today",
                items: grouped.today,
              },
              {
                key: "upcoming",
                title: "Upcoming Appointments",
                subtitle: "Confirmed and pending future visits",
                items: grouped.upcoming,
              },
              {
                key: "past",
                title: "Past Appointments",
                subtitle: "Completed and earlier visits",
                items: grouped.past,
              },
              {
                key: "cancelled",
                title: "Cancelled & Rejected",
                subtitle: "Cancelled or declined bookings",
                items: grouped.cancelled,
              },
            ];
            return sections
              .filter((sec) => statusFilter !== "" || sec.items.length > 0 || sec.key === "upcoming")
              .map((section) => (
                <section key={section.key} aria-labelledby={`sec-${section.key}`} className="space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
                    <div>
                      <h2 id={`sec-${section.key}`} className="text-lg font-semibold text-slate-900">
                        {section.title}
                      </h2>
                      <p className="text-xs text-slate-500">{section.subtitle}</p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                      {section.items.length}
                    </span>
                  </div>

                  {section.items.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-4 text-xs text-slate-500">
                      No {section.title.toLowerCase()} yet.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {section.items.map((appt) => {
                        const detail = detailById[appt.id];
                        const canModify = appt.status === "PENDING" || appt.status === "CONFIRMED";
                        return (
                          <article
                            key={appt.id}
                            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <h3 className="text-lg font-semibold text-slate-900">
                                  {appt.doctor_name}
                                </h3>
                                <p className="text-sm text-slate-600">
                                  {appt.doctor_specialization || "Consultation"} &bull;{" "}
                                  {appt.chamber_name} ({appt.chamber_city})
                                </p>
                                <p className="mt-1 text-sm font-medium text-slate-800">
                                  {new Date(appt.slot_start).toLocaleDateString([], {
                                    weekday: "short",
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                  })}{" "}
                                  &bull;{" "}
                                  {new Date(appt.slot_start).toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}{" "}
                                  &rarr;{" "}
                                  {new Date(appt.slot_end).toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </p>
                              </div>
                              <div className="flex flex-col items-end gap-1">
                                <span
                                  className={`rounded-full px-3 py-1 text-xs font-semibold ${statusBadgeClass(
                                    appt.status,
                                  )}`}
                                >
                                  {appt.status}
                                </span>
                                {appt.status === "PENDING" && appt.expires_at && (
                                  <span className="text-[11px] text-amber-700">
                                    Hold expires at{" "}
                                    {new Date(appt.expires_at).toLocaleTimeString([], {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                )}
                              </div>
                            </div>

                            {appt.reason && (
                              <p className="text-xs text-slate-600">
                                <strong>Reason:</strong> {appt.reason}
                              </p>
                            )}
                            {appt.cancellation_reason && (
                              <p className="text-xs text-slate-600">
                                <strong>Cancellation Note:</strong> {appt.cancellation_reason}
                              </p>
                            )}

                            <div className="flex flex-wrap gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => void handleToggleHistory(appt.id)}
                                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                {detail ? "Hide History" : "View History"}
                              </button>
                              {canModify && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenReschedule(appt)}
                                    className="rounded border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-100"
                                  >
                                    Request Reschedule
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCancelTargetId(appt.id)}
                                    className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                                  >
                                    Cancel Appointment
                                  </button>
                                </>
                              )}
                            </div>

                            {cancelTargetId === appt.id && (
                              <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2">
                                <label className="block text-xs font-medium text-red-900">
                                  Cancellation reason (optional)
                                </label>
                                <input
                                  type="text"
                                  value={cancelReason}
                                  onChange={(e) => setCancelReason(e.target.value)}
                                  className="w-full rounded border border-red-200 bg-white px-2.5 py-1.5 text-xs"
                                  placeholder="Schedule conflict"
                                />
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void handleConfirmCancel(appt.id)}
                                    className="rounded bg-red-700 px-3 py-1 text-xs font-medium text-white hover:bg-red-800"
                                  >
                                    Confirm Cancellation
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCancelTargetId(null)}
                                    className="rounded border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700"
                                  >
                                    Keep Appointment
                                  </button>
                                </div>
                              </div>
                            )}

                            {reschedTarget?.id === appt.id && (
                              <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-indigo-950">
                                    Select Proposed New Slot
                                  </span>
                                  <input
                                    type="date"
                                    value={reschedDate}
                                    onChange={(e) => {
                                      setReschedDate(e.target.value);
                                      void loadSlotsForReschedule(appt.chamber_id, e.target.value);
                                    }}
                                    className="rounded border border-indigo-200 bg-white px-2.5 py-1 text-xs"
                                  />
                                </div>
                                {loadingSlots ? (
                                  <p className="text-xs text-slate-600">Loading available slots...</p>
                                ) : reschedSlots.length === 0 ? (
                                  <p className="text-xs text-slate-600">
                                    No open slots on this date.
                                  </p>
                                ) : (
                                  <div className="flex flex-wrap gap-2">
                                    {reschedSlots.map((sl) => (
                                      <button
                                        key={sl.slot_start}
                                        type="button"
                                        onClick={() => setSelectedNewSlot(sl)}
                                        className={`rounded border px-2.5 py-1 text-xs font-medium ${
                                          selectedNewSlot?.slot_start === sl.slot_start
                                            ? "border-indigo-700 bg-indigo-700 text-white"
                                            : "border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-100"
                                        }`}
                                      >
                                        {sl.local_start}–{sl.local_end}
                                      </button>
                                    ))}
                                  </div>
                                )}
                                <input
                                  type="text"
                                  value={reschedReason}
                                  onChange={(e) => setReschedReason(e.target.value)}
                                  placeholder="Reason for reschedule request (optional)"
                                  className="w-full rounded border border-indigo-200 bg-white px-2.5 py-1.5 text-xs"
                                />
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    disabled={!selectedNewSlot}
                                    onClick={() => void handleSubmitRescheduleRequest()}
                                    className="rounded bg-indigo-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                                  >
                                    Submit Reschedule Request
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setReschedTarget(null)}
                                    className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}

                            {detail && (
                              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
                                <p className="font-semibold text-slate-800">Status History</p>
                                <ul className="space-y-1 text-slate-600">
                                  {detail.history.map((h) => (
                                    <li key={h.id}>
                                      {h.from_status ?? "NEW"} &rarr;{" "}
                                      <strong>{h.to_status}</strong> (
                                      {new Date(h.created_at).toLocaleString()})
                                      {h.reason ? ` — "${h.reason}"` : ""}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              ));
          })()}
        </div>
      )}
    </div>
  );
}
