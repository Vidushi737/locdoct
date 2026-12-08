import { useCallback, useEffect, useState, type FormEvent } from "react";
import { fetchMyChambers } from "../../services/chamberService";
import {
  closeChamberSlot,
  createChamberSchedule,
  createMyLeave,
  deleteChamberBreak,
  deleteChamberSchedule,
  deleteMyLeave,
  fetchChamberAvailability,
  fetchChamberSchedules,
  fetchMyLeaves,
  openSlotById,
} from "../../services/schedulingService";
import type {
  AvailabilitySlot,
  Chamber,
  ChamberSchedule,
  DoctorLeave,
  NormalizedApiError,
} from "../../types/api";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function DoctorSchedulesPage() {
  const [chambers, setChambers] = useState<Chamber[]>([]);
  const [selectedChamberId, setSelectedChamberId] = useState<string>("");
  const [schedules, setSchedules] = useState<ChamberSchedule[]>([]);
  const [leaves, setLeaves] = useState<DoctorLeave[]>([]);
  const [slotDate, setSlotDate] = useState(todayIsoDate());
  const [daySlots, setDaySlots] = useState<AvailabilitySlot[]>([]);

  const [weekday, setWeekday] = useState(0);
  const [openTime, setOpenTime] = useState("09:00");
  const [closeTime, setCloseTime] = useState("13:00");
  const [breakStart, setBreakStart] = useState("");
  const [breakEnd, setBreakEnd] = useState("");
  const [breakLabel, setBreakLabel] = useState("");

  const [leaveChamberId, setLeaveChamberId] = useState("");
  const [leaveStart, setLeaveStart] = useState(todayIsoDate());
  const [leaveEnd, setLeaveEnd] = useState(todayIsoDate());
  const [leaveReason, setLeaveReason] = useState("");

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadChamberScheduling = useCallback(async (chamberId: string, day: string) => {
    if (!chamberId) return;
    try {
      const [scheds, avail] = await Promise.all([
        fetchChamberSchedules(chamberId),
        fetchChamberAvailability(chamberId, day, day, true),
      ]);
      setSchedules(scheds);
      setDaySlots(avail.days[0]?.slots ?? []);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to load chamber schedules.");
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      try {
        const [myChambers, myLeaves] = await Promise.all([fetchMyChambers(), fetchMyLeaves()]);
        setChambers(myChambers);
        setLeaves(myLeaves);
        if (myChambers.length > 0) {
          setSelectedChamberId(myChambers[0].id);
          await loadChamberScheduling(myChambers[0].id, slotDate);
        }
      } catch (err) {
        setErrorMessage((err as NormalizedApiError).message || "Failed to load scheduling setup.");
      } finally {
        setLoading(false);
      }
    };
    void init();
    // Initial load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAddSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedChamberId) return;
    setFeedback(null);
    setErrorMessage(null);
    try {
      const breaks =
        breakStart && breakEnd
          ? [{ start_time: `${breakStart}:00`, end_time: `${breakEnd}:00`, label: breakLabel || null }]
          : [];
      await createChamberSchedule(selectedChamberId, {
        weekday,
        open_time: `${openTime}:00`,
        close_time: `${closeTime}:00`,
        breaks,
      });
      setBreakStart("");
      setBreakEnd("");
      setBreakLabel("");
      setFeedback("Weekly schedule saved.");
      await loadChamberScheduling(selectedChamberId, slotDate);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not create schedule.");
    }
  };

  const handleDeleteSchedule = async (scheduleId: string) => {
    if (!selectedChamberId) return;
    setFeedback(null);
    setErrorMessage(null);
    try {
      await deleteChamberSchedule(selectedChamberId, scheduleId);
      setFeedback("Schedule removed.");
      await loadChamberScheduling(selectedChamberId, slotDate);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not delete schedule.");
    }
  };

  const handleDeleteBreak = async (scheduleId: string, breakId: string) => {
    if (!selectedChamberId) return;
    try {
      await deleteChamberBreak(selectedChamberId, scheduleId, breakId);
      await loadChamberScheduling(selectedChamberId, slotDate);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not delete break.");
    }
  };

  const handleAddLeave = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMessage(null);
    try {
      const created = await createMyLeave({
        chamber_id: leaveChamberId || null,
        start_date: leaveStart,
        end_date: leaveEnd,
        reason: leaveReason.trim() || null,
      });
      setLeaves((prev) => [...prev, created]);
      setLeaveReason("");
      setFeedback("Leave recorded.");
      if (selectedChamberId) {
        await loadChamberScheduling(selectedChamberId, slotDate);
      }
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not create leave.");
    }
  };

  const handleDeleteLeave = async (leaveId: string) => {
    try {
      await deleteMyLeave(leaveId);
      setLeaves((prev) => prev.filter((lv) => lv.id !== leaveId));
      if (selectedChamberId) {
        await loadChamberScheduling(selectedChamberId, slotDate);
      }
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not delete leave.");
    }
  };

  const handleToggleSlot = async (slot: AvailabilitySlot) => {
    if (!selectedChamberId) return;
    setFeedback(null);
    setErrorMessage(null);
    try {
      if (slot.status === "AVAILABLE") {
        await closeChamberSlot(selectedChamberId, slot.slot_start, slot.slot_end);
        setFeedback(`Closed ${slot.local_start}–${slot.local_end}.`);
      } else if (slot.status === "CLOSED" && slot.slot_id) {
        await openSlotById(slot.slot_id);
        setFeedback(`Reopened ${slot.local_start}–${slot.local_end}.`);
      }
      await loadChamberScheduling(selectedChamberId, slotDate);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not update slot.");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Chamber Schedules &amp; Availability</h1>
        <p className="mt-1 text-sm text-slate-600">
          Configure weekly recurring clinic timings, breaks, leave dates, and manual slot controls.
        </p>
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
        <p className="text-sm text-slate-600">Loading chambers and schedules...</p>
      ) : chambers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
          Add at least one chamber first on the Chambers page before configuring schedules.
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center gap-3">
            <label htmlFor="schedule-chamber-select" className="text-sm font-medium text-slate-700">
              Active Chamber
            </label>
            <select
              id="schedule-chamber-select"
              value={selectedChamberId}
              onChange={(e) => {
                setSelectedChamberId(e.target.value);
                void loadChamberScheduling(e.target.value, slotDate);
              }}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
            >
              {chambers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.city})
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <h2 className="text-lg font-semibold text-slate-900">Add Weekly Schedule</h2>
              <form onSubmit={handleAddSchedule} className="space-y-3">
                <div>
                  <label htmlFor="sched-weekday" className="block text-xs font-medium text-slate-700">
                    Day of Week
                  </label>
                  <select
                    id="sched-weekday"
                    value={weekday}
                    onChange={(e) => setWeekday(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {WEEKDAYS.map((name, idx) => (
                      <option key={name} value={idx}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="sched-open" className="block text-xs font-medium text-slate-700">
                      Open Time
                    </label>
                    <input
                      id="sched-open"
                      type="time"
                      value={openTime}
                      onChange={(e) => setOpenTime(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="sched-close" className="block text-xs font-medium text-slate-700">
                      Close Time
                    </label>
                    <input
                      id="sched-close"
                      type="time"
                      value={closeTime}
                      onChange={(e) => setCloseTime(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="break-start" className="block text-xs text-slate-600">
                      Break Start (opt.)
                    </label>
                    <input
                      id="break-start"
                      type="time"
                      value={breakStart}
                      onChange={(e) => setBreakStart(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="break-end" className="block text-xs text-slate-600">
                      Break End (opt.)
                    </label>
                    <input
                      id="break-end"
                      type="time"
                      value={breakEnd}
                      onChange={(e) => setBreakEnd(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="break-label" className="block text-xs text-slate-600">
                      Label
                    </label>
                    <input
                      id="break-label"
                      type="text"
                      value={breakLabel}
                      onChange={(e) => setBreakLabel(e.target.value)}
                      placeholder="Lunch"
                      className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Save Schedule Rule
                </button>
              </form>

              <div className="space-y-2 pt-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Configured Weekly Timings ({schedules.length})
                </h3>
                {schedules.length === 0 ? (
                  <p className="text-xs text-slate-500">No schedules configured for this chamber.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {schedules.map((sch) => (
                      <li
                        key={sch.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            {WEEKDAYS[sch.weekday]}: {sch.open_time.slice(0, 5)}–
                            {sch.close_time.slice(0, 5)}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSchedule(sch.id)}
                            className="text-red-700 hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                        {sch.breaks.map((b) => (
                          <div key={b.id} className="flex items-center justify-between text-slate-600">
                            <span>
                              Break: {b.start_time.slice(0, 5)}–{b.end_time.slice(0, 5)}
                              {b.label ? ` (${b.label})` : ""}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleDeleteBreak(sch.id, b.id)}
                              className="text-slate-500 hover:text-red-700"
                            >
                              Delete break
                            </button>
                          </div>
                        ))}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-slate-900">Manual Date Slot Control</h2>
                <input
                  type="date"
                  value={slotDate}
                  onChange={(e) => {
                    setSlotDate(e.target.value);
                    void loadChamberScheduling(selectedChamberId, e.target.value);
                  }}
                  className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                />
              </div>

              {daySlots.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No generated slots on {slotDate} (no active schedule rule, on leave, or beyond
                  booking window).
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {daySlots.map((slot) => (
                    <button
                      key={slot.slot_start}
                      type="button"
                      disabled={slot.status === "BOOKED"}
                      onClick={() => void handleToggleSlot(slot)}
                      className={`rounded border px-3 py-1.5 text-xs font-medium ${
                        slot.status === "BOOKED"
                          ? "border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed"
                          : slot.status === "CLOSED"
                            ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                            : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                      }`}
                    >
                      {slot.local_start}–{slot.local_end} ({slot.status})
                    </button>
                  ))}
                </div>
              )}

              <div className="border-t border-slate-200 pt-4 space-y-3">
                <h2 className="text-base font-semibold text-slate-900">Doctor Leaves</h2>
                <form onSubmit={handleAddLeave} className="grid grid-cols-2 gap-2 text-xs">
                  <select
                    value={leaveChamberId}
                    onChange={(e) => setLeaveChamberId(e.target.value)}
                    className="col-span-2 rounded border border-slate-300 bg-white px-2.5 py-1.5"
                  >
                    <option value="">All Chambers</option>
                    {chambers.map((c) => (
                      <option key={c.id} value={c.id}>
                        Only: {c.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={leaveStart}
                    onChange={(e) => setLeaveStart(e.target.value)}
                    className="rounded border border-slate-300 px-2.5 py-1.5"
                    required
                  />
                  <input
                    type="date"
                    value={leaveEnd}
                    onChange={(e) => setLeaveEnd(e.target.value)}
                    className="rounded border border-slate-300 px-2.5 py-1.5"
                    required
                  />
                  <input
                    type="text"
                    value={leaveReason}
                    onChange={(e) => setLeaveReason(e.target.value)}
                    placeholder="Reason (optional)"
                    className="col-span-2 rounded border border-slate-300 px-2.5 py-1.5"
                  />
                  <button
                    type="submit"
                    className="col-span-2 rounded bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800"
                  >
                    Add Leave Dates
                  </button>
                </form>

                {leaves.length > 0 && (
                  <ul className="space-y-1 text-xs">
                    {leaves.map((lv) => (
                      <li
                        key={lv.id}
                        className="flex items-center justify-between rounded border border-slate-200 bg-slate-50 px-3 py-1.5"
                      >
                        <span>
                          {lv.start_date} &rarr; {lv.end_date}
                          {lv.reason ? ` (${lv.reason})` : ""}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteLeave(lv.id)}
                          className="text-red-700 hover:underline"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
