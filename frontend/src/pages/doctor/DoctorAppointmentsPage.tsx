import { useCallback, useEffect, useState } from "react";
import {
  cancelAppointment,
  completeAppointment,
  confirmAppointment,
  doctorRescheduleAppointment,
  fetchAppointmentDetail,
  fetchDoctorAppointments,
  fetchDoctorDailySchedule,
  markAppointmentNoShow,
  rejectAppointment,
  updateAppointmentNotes,
} from "../../services/appointmentService";
import { fetchChamberAvailability } from "../../services/schedulingService";
import type {
  Appointment,
  AppointmentDetail,
  AvailabilitySlot,
  DailyScheduleEntry,
  DailyScheduleResponse,
  NormalizedApiError,
} from "../../types/api";

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function dailyStatusPill(status: DailyScheduleEntry["entry_status"]): string {
  switch (status) {
    case "AVAILABLE":
      return "bg-emerald-100 text-emerald-800";
    case "CONFIRMED":
      return "bg-sky-100 text-sky-900";
    case "PENDING":
      return "bg-amber-100 text-amber-800";
    case "COMPLETED":
      return "bg-indigo-100 text-indigo-800";
    case "CLOSED":
      return "bg-slate-200 text-slate-700";
    case "CANCELLED":
    case "REJECTED":
    case "NO_SHOW":
      return "bg-rose-100 text-rose-800";
  }
}

export function DoctorAppointmentsPage() {
  const [activeTab, setActiveTab] = useState<"daily" | "inbox">("daily");
  const [scheduleDate, setScheduleDate] = useState(todayIsoDate());
  const [dailySchedule, setDailySchedule] = useState<DailyScheduleResponse | null>(null);
  const [dailyLoading, setDailyLoading] = useState(true);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);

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

  const loadDailySchedule = useCallback(async (day: string) => {
    setDailyLoading(true);
    try {
      const data = await fetchDoctorDailySchedule({ date: day });
      setDailySchedule(data);
    } catch {
      setDailySchedule(null);
    } finally {
      setDailyLoading(false);
    }
  }, []);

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
    void loadDailySchedule(scheduleDate);
  }, [loadDailySchedule, scheduleDate]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  const applyUpdated = (updated: Appointment, msg: string) => {
    setAppointments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    setFeedback(msg);
    void loadDailySchedule(scheduleDate);
  };

  const handleSaveDoctorNotes = async (appointmentId: string) => {
    setFeedback(null);
    setErrorMessage(null);
    try {
      const updated = await updateAppointmentNotes(appointmentId, noteDrafts[appointmentId] ?? "");
      setEditingNoteId(null);
      applyUpdated(updated, "Private consultation notes saved.");
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not save consultation notes.");
    }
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
          <h1 className="text-2xl font-bold text-slate-900">Appointments &amp; Daily Schedule</h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage time-slot consultations day by day — confirm requests, record outcomes, and add
            private notes without token numbers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("daily")}
              className={`rounded-md px-3 py-1.5 font-semibold ${
                activeTab === "daily" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              Daily Schedule
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("inbox")}
              className={`rounded-md px-3 py-1.5 font-semibold ${
                activeTab === "inbox" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              All Requests
            </button>
          </div>

          {activeTab === "inbox" && (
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
          )}
        </div>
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

      {activeTab === "daily" && (dailySchedule !== null || dailyLoading || appointments.length === 0) ? (
        <div className="space-y-4">
          {/* Date navigation controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setScheduleDate((d) => shiftIsoDate(d, -1))}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                &larr; Previous Day
              </button>
              <input
                type="date"
                aria-label="Select schedule date"
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-900"
              />
              <button
                type="button"
                onClick={() => setScheduleDate(todayIsoDate())}
                className="rounded border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setScheduleDate((d) => shiftIsoDate(d, 1))}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Next Day &rarr;
              </button>
            </div>
            {dailySchedule && (
              <span className="text-xs text-slate-600">
                Schedule for <strong>{dailySchedule.doctor_name}</strong> ({dailySchedule.date})
              </span>
            )}
          </div>

          {/* Summary counts */}
          {dailySchedule && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: "Total Bookings", val: dailySchedule.summary.total_appointments },
                { label: "Confirmed", val: dailySchedule.summary.confirmed_count },
                { label: "Pending", val: dailySchedule.summary.pending_count },
                { label: "Completed", val: dailySchedule.summary.completed_count },
                { label: "Cancelled", val: dailySchedule.summary.cancelled_count },
                { label: "Open Slots", val: dailySchedule.summary.available_slots_count },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm"
                >
                  <p className="text-[11px] font-medium text-slate-500">{stat.label}</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{stat.val}</p>
                </div>
              ))}
            </div>
          )}

          {dailyLoading ? (
            <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
          ) : !dailySchedule || dailySchedule.entries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
              No consultation slots or appointments scheduled on {scheduleDate}. Configure weekly
              timings or special working hours in Schedules.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Patient &amp; Chamber</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Actions &amp; Private Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {dailySchedule.entries.map((entry, idx) => {
                    const appt = entry.appointment;
                    return (
                      <tr key={`${entry.chamber_id}-${entry.slot_start}-${idx}`} className="align-top">
                        <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">
                          {entry.local_start} – {entry.local_end}
                        </td>
                        <td className="px-4 py-3">
                          {appt ? (
                            <div className="space-y-0.5">
                              <p className="font-semibold text-slate-900">{appt.patient_name}</p>
                              <p className="text-slate-500">{entry.chamber_name}</p>
                              {appt.reason && (
                                <p className="text-slate-600">Reason: {appt.reason}</p>
                              )}
                              {appt.doctor_notes && editingNoteId !== appt.id && (
                                <p className="mt-1 rounded bg-slate-100 px-2 py-1 text-[11px] text-slate-700">
                                  <strong>Private Note:</strong> {appt.doctor_notes}
                                </p>
                              )}
                              {editingNoteId === appt.id && (
                                <div className="mt-2 flex flex-col gap-1.5">
                                  <input
                                    type="text"
                                    value={noteDrafts[appt.id] ?? appt.doctor_notes ?? ""}
                                    onChange={(e) =>
                                      setNoteDrafts((prev) => ({
                                        ...prev,
                                        [appt.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Private note (only visible to you)"
                                    className="rounded border border-slate-300 px-2 py-1 text-xs"
                                  />
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveDoctorNotes(appt.id)}
                                      className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white"
                                    >
                                      Save Note
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingNoteId(null)}
                                      className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-600"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div>
                              <p className="font-medium text-slate-700">
                                {entry.entry_status === "AVAILABLE" ? "Available" : "Unavailable"}
                              </p>
                              <p className="text-slate-500">{entry.chamber_name}</p>
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${dailyStatusPill(
                              entry.entry_status,
                            )}`}
                          >
                            {entry.entry_status === "AVAILABLE" ? "Bookable" : entry.entry_status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {appt ? (
                            <div className="flex flex-wrap gap-1.5">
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
                                    className="rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-800"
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
                                    className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100"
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
                                    className="rounded bg-indigo-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-800"
                                  >
                                    Complete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleAction(
                                        () => cancelAppointment(appt.id, "Cancelled by clinic"),
                                        "Appointment cancelled.",
                                      )
                                    }
                                    className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100"
                                  >
                                    Cancel
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setNoteDrafts((prev) => ({
                                    ...prev,
                                    [appt.id]: prev[appt.id] ?? appt.doctor_notes ?? "",
                                  }));
                                  setEditingNoteId((curr) => (curr === appt.id ? null : appt.id));
                                }}
                                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                {appt.doctor_notes ? "Edit Note" : "Add Note"}
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : loading ? (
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
