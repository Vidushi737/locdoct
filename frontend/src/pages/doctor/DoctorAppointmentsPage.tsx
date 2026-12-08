import { useCallback, useEffect, useState } from "react";
import {
  cancelAppointment,
  completeAppointment,
  confirmAppointment,
  doctorRescheduleAppointment,
  fetchAppointmentDetail,
  fetchDoctorAppointments,
  markAppointmentNoShow,
  rejectAppointment,
} from "../../services/appointmentService";
import { fetchChamberAvailability } from "../../services/schedulingService";
import type {
  Appointment,
  AppointmentDetail,
  AvailabilitySlot,
  NormalizedApiError,
} from "../../types/api";

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function DoctorAppointmentsPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [detailById, setDetailById] = useState<Record<string, AppointmentDetail>>({});

  const [reschedTarget, setReschedTarget] = useState<Appointment | null>(null);
  const [reschedDate, setReschedDate] = useState(todayIsoDate());
  const [reschedSlots, setReschedSlots] = useState<AvailabilitySlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlot | null>(null);
  const [reschedReason, setReschedReason] = useState("");

  const loadInbox = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchDoctorAppointments({
        status: statusFilter || undefined,
        limit: 50,
      });
      setAppointments(data.items);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to load appointment inbox.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  const applyUpdated = (updated: Appointment, msg: string) => {
    setAppointments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    setFeedback(msg);
  };

  const handleAction = async (
    action: () => Promise<Appointment>,
    successMsg: string,
  ) => {
    setFeedback(null);
    setErrorMessage(null);
    try {
      const updated = await action();
      applyUpdated(updated, successMsg);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Action failed.");
    }
  };

  const handleToggleDetail = async (appointmentId: string) => {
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
      setErrorMessage((err as NormalizedApiError).message || "Could not load details.");
    }
  };

  const loadRescheduleSlots = async (chamberId: string, day: string) => {
    setSelectedSlot(null);
    try {
      const avail = await fetchChamberAvailability(chamberId, day, day, false);
      setReschedSlots(avail.days[0]?.slots ?? []);
    } catch {
      setReschedSlots([]);
    }
  };

  const handleOpenReschedule = (appt: Appointment) => {
    const day = todayIsoDate();
    setReschedTarget(appt);
    setReschedDate(day);
    setReschedReason("");
    void loadRescheduleSlots(appt.chamber_id, day);
  };

  const handleConfirmReschedule = async (
    appointmentId: string,
    slotStart: string,
    slotEnd: string,
    reason?: string,
  ) => {
    setFeedback(null);
    setErrorMessage(null);
    try {
      const updated = await doctorRescheduleAppointment(appointmentId, {
        new_slot_start: slotStart,
        new_slot_end: slotEnd,
        reason,
      });
      setReschedTarget(null);
      applyUpdated(updated, "Appointment rescheduled.");
      const detail = await fetchAppointmentDetail(appointmentId);
      setDetailById((prev) => ({ ...prev, [appointmentId]: detail }));
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Reschedule failed.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Appointment Inbox</h1>
          <p className="mt-1 text-sm text-slate-600">
            Review booking requests, confirm or reschedule appointments, and record visit outcomes.
          </p>
        </div>
        <select
          aria-label="Filter appointments by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="PENDING">Pending</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="COMPLETED">Completed</option>
          <option value="NO_SHOW">No Show</option>
          <option value="REJECTED">Rejected</option>
          <option value="CANCELLED">Cancelled</option>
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
        <p className="text-sm text-slate-600">Loading inbox...</p>
      ) : appointments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          No appointments in this view.
        </div>
      ) : (
        <div className="space-y-4">
          {appointments.map((appt) => {
            const detail = detailById[appt.id];
            return (
              <article
                key={appt.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">{appt.patient_name}</h2>
                    <p className="text-sm text-slate-600">
                      {appt.chamber_name} ({appt.chamber_city})
                    </p>
                    <p className="mt-1 text-sm font-medium text-slate-800">
                      {new Date(appt.slot_start).toLocaleString()} &rarr;{" "}
                      {new Date(appt.slot_end).toLocaleTimeString()}
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-800">
                    {appt.status}
                  </span>
                </div>

                {appt.reason && (
                  <p className="text-xs text-slate-600">
                    <strong>Visit Reason:</strong> {appt.reason}
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  {appt.status === "PENDING" && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void handleAction(
                            () => confirmAppointment(appt.id),
                            `Confirmed appointment for ${appt.patient_name}.`,
                          )
                        }
                        className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleAction(
                            () => rejectAppointment(appt.id, "Declined by practitioner"),
                            `Rejected appointment for ${appt.patient_name}.`,
                          )
                        }
                        className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                      >
                        Reject
                      </button>
                    </>
                  )}

                  {appt.status === "CONFIRMED" && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void handleAction(
                            () => completeAppointment(appt.id),
                            `Marked ${appt.patient_name}'s visit completed.`,
                          )
                        }
                        className="rounded bg-indigo-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-800"
                      >
                        Complete
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleAction(
                            () => markAppointmentNoShow(appt.id),
                            `Marked ${appt.patient_name} as no-show.`,
                          )
                        }
                        className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        No Show
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleAction(
                            () => cancelAppointment(appt.id, "Cancelled by clinic"),
                            "Appointment cancelled.",
                          )
                        }
                        className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                      >
                        Cancel
                      </button>
                    </>
                  )}

                  {(appt.status === "PENDING" || appt.status === "CONFIRMED") && (
                    <button
                      type="button"
                      onClick={() => handleOpenReschedule(appt)}
                      className="rounded border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-100"
                    >
                      Reschedule
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleToggleDetail(appt.id)}
                    className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {detail ? "Hide Details" : "History & Requests"}
                  </button>
                </div>

                {reschedTarget?.id === appt.id && (
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <strong className="text-indigo-950">Pick New Slot</strong>
                      <input
                        type="date"
                        value={reschedDate}
                        onChange={(e) => {
                          setReschedDate(e.target.value);
                          void loadRescheduleSlots(appt.chamber_id, e.target.value);
                        }}
                        className="rounded border border-indigo-200 bg-white px-2 py-1"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {reschedSlots.length === 0 ? (
                        <span className="text-slate-600">No open slots on this date.</span>
                      ) : (
                        reschedSlots.map((sl) => (
                          <button
                            key={sl.slot_start}
                            type="button"
                            onClick={() => setSelectedSlot(sl)}
                            className={`rounded border px-2.5 py-1 font-medium ${
                              selectedSlot?.slot_start === sl.slot_start
                                ? "border-indigo-700 bg-indigo-700 text-white"
                                : "border-indigo-200 bg-white text-indigo-900"
                            }`}
                          >
                            {sl.local_start}–{sl.local_end}
                          </button>
                        ))
                      )}
                    </div>
                    <input
                      type="text"
                      value={reschedReason}
                      onChange={(e) => setReschedReason(e.target.value)}
                      placeholder="Reschedule note (optional)"
                      className="w-full rounded border border-indigo-200 bg-white px-2.5 py-1.5"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={!selectedSlot}
                        onClick={() =>
                          selectedSlot &&
                          void handleConfirmReschedule(
                            appt.id,
                            selectedSlot.slot_start,
                            selectedSlot.slot_end,
                            reschedReason || undefined,
                          )
                        }
                        className="rounded bg-indigo-700 px-3 py-1.5 font-medium text-white disabled:opacity-50"
                      >
                        Apply Reschedule
                      </button>
                      <button
                        type="button"
                        onClick={() => setReschedTarget(null)}
                        className="rounded border border-slate-300 bg-white px-3 py-1.5"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}

                {detail && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
                    {detail.reschedule_requests.filter((r) => r.status === "PENDING").length > 0 && (
                      <div className="space-y-1">
                        <p className="font-semibold text-indigo-900">Pending Patient Reschedule Requests</p>
                        {detail.reschedule_requests
                          .filter((r) => r.status === "PENDING")
                          .map((r) => (
                            <div
                              key={r.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded border border-indigo-200 bg-white px-2.5 py-1.5"
                            >
                              <span>
                                Requested: {new Date(r.proposed_slot_start).toLocaleString()}
                                {r.reason ? ` (${r.reason})` : ""}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleConfirmReschedule(
                                    appt.id,
                                    r.proposed_slot_start,
                                    r.proposed_slot_end,
                                    "Approved patient reschedule request",
                                  )
                                }
                                className="rounded bg-indigo-700 px-2.5 py-1 text-white"
                              >
                                Approve &amp; Move
                              </button>
                            </div>
                          ))}
                      </div>
                    )}
                    <p className="font-semibold text-slate-800">Audit History</p>
                    <ul className="space-y-1 text-slate-600">
                      {detail.history.map((h) => (
                        <li key={h.id}>
                          {h.from_status ?? "NEW"} &rarr; <strong>{h.to_status}</strong>{" "}
                          ({new Date(h.created_at).toLocaleString()})
                          {h.reason ? ` — ${h.reason}` : ""}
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
    </div>
  );
}
