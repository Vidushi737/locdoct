import { useCallback, useEffect, useState, type FormEvent } from "react";
import { fetchMyChambers } from "../../services/chamberService";
import { fetchMyDoctorProfile, updateMyBookingSettings } from "../../services/doctorService";
import {
  closeChamberSlot,
  createBatchChamberSchedules,
  createChamberSchedule,
  createMyLeave,
  deleteChamberBreak,
  deleteChamberSchedule,
  deleteDateOverride,
  deleteMyLeave,
  fetchChamberAvailability,
  fetchChamberSchedules,
  fetchDateOverrides,
  fetchMyLeaves,
  openSlotById,
  upsertDateOverride,
} from "../../services/schedulingService";
import type {
  AvailabilitySlot,
  Chamber,
  ChamberSchedule,
  DateOverrideRecord,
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
  const [overrides, setOverrides] = useState<DateOverrideRecord[]>([]);
  const [leaves, setLeaves] = useState<DoctorLeave[]>([]);
  const [slotDate, setSlotDate] = useState(todayIsoDate());
  const [daySlots, setDaySlots] = useState<AvailabilitySlot[]>([]);

  // Batch multi-day schedule configuration
  const [batchWeekdays, setBatchWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5]);
  const [batchOpenTime, setBatchOpenTime] = useState("09:00");
  const [batchCloseTime, setBatchCloseTime] = useState("13:00");
  const [batchDuration, setBatchDuration] = useState("30");
  const [batchBreakStart, setBatchBreakStart] = useState("");
  const [batchBreakEnd, setBatchBreakEnd] = useState("");
  const [batchBreakLabel, setBatchBreakLabel] = useState("");
  const [batchReplaceExisting, setBatchReplaceExisting] = useState(false);

  // Date-specific special hours or off-day override
  const [overrideDate, setOverrideDate] = useState(todayIsoDate());
  const [overrideAvailable, setOverrideAvailable] = useState(true);
  const [overrideOpen, setOverrideOpen] = useState("10:00");
  const [overrideClose, setOverrideClose] = useState("14:00");
  const [overrideDuration, setOverrideDuration] = useState("");
  const [overrideReason, setOverrideReason] = useState("");

  // Auto-confirm vs Manual approval settings
  const [autoConfirm, setAutoConfirm] = useState(false);
  const [pendingExpiryMinutes, setPendingExpiryMinutes] = useState("30");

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
      const [scheds, avail, ovrs] = await Promise.all([
        fetchChamberSchedules(chamberId),
        fetchChamberAvailability(chamberId, day, day, true),
        fetchDateOverrides(chamberId).catch(() => []),
      ]);
      setSchedules(scheds);
      setDaySlots(avail.days[0]?.slots ?? []);
      setOverrides(ovrs);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Failed to load chamber schedules.");
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      try {
        const [myChambers, myLeaves, profile] = await Promise.all([
          fetchMyChambers(),
          fetchMyLeaves(),
          fetchMyDoctorProfile().catch(() => null),
        ]);
        setChambers(myChambers);
        setLeaves(myLeaves);
        if (profile) {
          setAutoConfirm(Boolean(profile.auto_confirm_appointments));
          setPendingExpiryMinutes(String(profile.pending_expiry_minutes ?? 30));
        }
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

  const toggleBatchWeekday = (dayIdx: number) => {
    setBatchWeekdays((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx].sort(),
    );
  };

  const handleBatchScheduleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedChamberId || batchWeekdays.length === 0) return;
    setFeedback(null);
    setErrorMessage(null);
    try {
      const breaks =
        batchBreakStart && batchBreakEnd
          ? [
              {
                start_time: `${batchBreakStart}:00`,
                end_time: `${batchBreakEnd}:00`,
                label: batchBreakLabel || null,
              },
            ]
          : [];
      await createBatchChamberSchedules(selectedChamberId, {
        weekdays: batchWeekdays,
        open_time: `${batchOpenTime}:00`,
        close_time: `${batchCloseTime}:00`,
        slot_duration_override_minutes: batchDuration.trim() ? Number(batchDuration) : null,
        breaks,
        replace_existing_for_weekdays: batchReplaceExisting,
      });
      setFeedback(
        "Batch weekly schedule applied cleanly. Existing confirmed appointments remain untouched.",
      );
      await loadChamberScheduling(selectedChamberId, slotDate);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not apply batch schedules.");
    }
  };

  const handleSaveOverride = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedChamberId) return;
    setFeedback(null);
    setErrorMessage(null);
    try {
      await upsertDateOverride(selectedChamberId, {
        override_date: overrideDate,
        is_available: overrideAvailable,
        open_time: overrideAvailable ? `${overrideOpen}:00` : null,
        close_time: overrideAvailable ? `${overrideClose}:00` : null,
        slot_duration_override_minutes:
          overrideAvailable && overrideDuration.trim() ? Number(overrideDuration) : null,
        reason: overrideReason.trim() || null,
      });
      setOverrideReason("");
      setFeedback(`Date override saved for ${overrideDate}.`);
      await loadChamberScheduling(selectedChamberId, slotDate);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not save date override.");
    }
  };

  const handleRemoveOverride = async (overrideId: string) => {
    if (!selectedChamberId) return;
    try {
      await deleteDateOverride(selectedChamberId, overrideId);
      setFeedback("Date override removed.");
      await loadChamberScheduling(selectedChamberId, slotDate);
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not remove date override.");
    }
  };

  const handleSaveBookingSettings = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMessage(null);
    try {
      const updated = await updateMyBookingSettings({
        auto_confirm_appointments: autoConfirm,
        pending_expiry_minutes: Math.max(5, Number(pendingExpiryMinutes) || 30),
      });
      setAutoConfirm(Boolean(updated.auto_confirm_appointments));
      setPendingExpiryMinutes(String(updated.pending_expiry_minutes ?? 30));
      setFeedback("Booking confirmation & hold expiry policy updated.");
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not update booking settings.");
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

          {/* Booking confirmation mode & batch Mon-Sat configuration */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Multi-Day Weekly Builder
                  </h2>
                  <p className="text-xs text-slate-600">
                    Set morning/evening clinic shifts across Mon–Sat with lunch breaks and slot
                    duration. Existing confirmed appointments are never deleted.
                  </p>
                </div>
                <div className="flex gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setBatchWeekdays([0, 1, 2, 3, 4, 5])}
                    className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50"
                  >
                    Mon–Sat
                  </button>
                  <button
                    type="button"
                    onClick={() => setBatchWeekdays([0, 1, 2, 3, 4])}
                    className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50"
                  >
                    Mon–Fri
                  </button>
                </div>
              </div>

              <form onSubmit={handleBatchScheduleSave} className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((name, idx) => {
                    const selected = batchWeekdays.includes(idx);
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => toggleBatchWeekday(idx)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                          selected
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {name.slice(0, 3)}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="batch-open" className="block text-xs font-medium text-slate-700">
                      Open
                    </label>
                    <input
                      id="batch-open"
                      type="time"
                      value={batchOpenTime}
                      onChange={(e) => setBatchOpenTime(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="batch-close" className="block text-xs font-medium text-slate-700">
                      Close
                    </label>
                    <input
                      id="batch-close"
                      type="time"
                      value={batchCloseTime}
                      onChange={(e) => setBatchCloseTime(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="batch-dur" className="block text-xs font-medium text-slate-700">
                      Slot (min)
                    </label>
                    <input
                      id="batch-dur"
                      type="number"
                      min={5}
                      max={240}
                      value={batchDuration}
                      onChange={(e) => setBatchDuration(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="batch-brk-s" className="block text-xs text-slate-600">
                      Break Start
                    </label>
                    <input
                      id="batch-brk-s"
                      type="time"
                      value={batchBreakStart}
                      onChange={(e) => setBatchBreakStart(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="batch-brk-e" className="block text-xs text-slate-600">
                      Break End
                    </label>
                    <input
                      id="batch-brk-e"
                      type="time"
                      value={batchBreakEnd}
                      onChange={(e) => setBatchBreakEnd(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="batch-brk-l" className="block text-xs text-slate-600">
                      Label
                    </label>
                    <input
                      id="batch-brk-l"
                      type="text"
                      value={batchBreakLabel}
                      onChange={(e) => setBatchBreakLabel(e.target.value)}
                      placeholder="Lunch"
                      className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={batchReplaceExisting}
                    onChange={(e) => setBatchReplaceExisting(e.target.checked)}
                  />
                  Replace existing shifts on selected days (keep off if adding evening shift alongside morning)
                </label>

                <button
                  type="submit"
                  disabled={batchWeekdays.length === 0}
                  className="w-full rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  Apply to Selected Days ({batchWeekdays.length})
                </button>
              </form>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
              <div className="space-y-3">
                <h2 className="text-lg font-semibold text-slate-900">
                  Approval Mode &amp; Pending Slot Expiry
                </h2>
                <form onSubmit={handleSaveBookingSettings} className="space-y-3 text-xs">
                  <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <input
                      type="checkbox"
                      checked={autoConfirm}
                      onChange={(e) => setAutoConfirm(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="block text-slate-900">
                        Automatically confirm patient appointments
                      </strong>
                      <span className="text-slate-600">
                        When off, slots are held as Pending for manual doctor approval and release
                        automatically if unconfirmed before expiry.
                      </span>
                    </span>
                  </label>
                  <div className="flex items-center gap-3">
                    <label htmlFor="pending-expiry" className="text-slate-700 font-medium">
                      Pending reservation expiry (minutes)
                    </label>
                    <input
                      id="pending-expiry"
                      type="number"
                      min={5}
                      max={1440}
                      value={pendingExpiryMinutes}
                      onChange={(e) => setPendingExpiryMinutes(e.target.value)}
                      className="w-24 rounded border border-slate-300 px-2.5 py-1 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-md bg-slate-900 px-3.5 py-1.5 font-semibold text-white hover:bg-slate-800"
                  >
                    Save Booking Policy
                  </button>
                </form>
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-3">
                <h2 className="text-base font-semibold text-slate-900">
                  Special Date Hours / Single-Day Off
                </h2>
                <form onSubmit={handleSaveOverride} className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={overrideDate}
                      onChange={(e) => setOverrideDate(e.target.value)}
                      className="rounded border border-slate-300 px-2.5 py-1.5"
                      required
                    />
                    <select
                      value={overrideAvailable ? "OPEN" : "OFF"}
                      onChange={(e) => setOverrideAvailable(e.target.value === "OPEN")}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                    >
                      <option value="OPEN">Special Working Hours</option>
                      <option value="OFF">Mark Date Unavailable / Closed</option>
                    </select>
                  </div>
                  {overrideAvailable && (
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="time"
                        value={overrideOpen}
                        onChange={(e) => setOverrideOpen(e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1.5"
                        required
                      />
                      <input
                        type="time"
                        value={overrideClose}
                        onChange={(e) => setOverrideClose(e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1.5"
                        required
                      />
                      <input
                        type="number"
                        min={5}
                        max={240}
                        value={overrideDuration}
                        onChange={(e) => setOverrideDuration(e.target.value)}
                        placeholder="Slot min"
                        className="rounded border border-slate-300 px-2 py-1.5"
                      />
                    </div>
                  )}
                  <input
                    type="text"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Reason (e.g. Festival half-day)"
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                  />
                  <button
                    type="submit"
                    className="rounded bg-indigo-700 px-3 py-1.5 font-semibold text-white hover:bg-indigo-800"
                  >
                    Save Date Override
                  </button>
                </form>

                {overrides.length > 0 && (
                  <ul className="space-y-1 text-xs">
                    {overrides.map((ovr) => (
                      <li
                        key={ovr.id}
                        className="flex items-center justify-between rounded border border-slate-200 bg-slate-50 px-3 py-1.5"
                      >
                        <span>
                          <strong>{ovr.override_date}</strong>:{" "}
                          {ovr.is_available
                            ? `${ovr.open_time?.slice(0, 5)}–${ovr.close_time?.slice(0, 5)}`
                            : "Closed / Off"}
                          {ovr.reason ? ` (${ovr.reason})` : ""}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRemoveOverride(ovr.id)}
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
