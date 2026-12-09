import { useEffect, useState } from "react";
import { CalendarClock, FileText, History } from "lucide-react";
import { Link } from "react-router-dom";
import { LiquidDropBackdrop } from "../../components/LiquidDrops";
import { ScribbleUnderline } from "../../components/ScribbleDecoration";
import { fetchPatientAppointments } from "../../services/appointmentService";
import type { Appointment, NormalizedApiError } from "../../types/api";

const HISTORY_STATUSES = new Set(["COMPLETED", "CANCELLED", "REJECTED", "NO_SHOW"]);

function badgeClass(status: string): string {
  if (status === "COMPLETED") return "bg-emerald-500/15 text-emerald-300 border-emerald-400/30";
  if (status === "CANCELLED" || status === "REJECTED") {
    return "bg-rose-500/15 text-rose-300 border-rose-400/30";
  }
  return "bg-slate-700/40 text-slate-300 border-white/15";
}

export function PatientAppointmentHistoryPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchPatientAppointments({ limit: 50 })
      .then((data) => {
        setAppointments(data.items.filter((item) => HISTORY_STATUSES.has(item.status)));
      })
      .catch((err) => {
        setErrorMessage((err as NormalizedApiError).message || "Failed to load appointment history.");
      })
      .finally(() => setLoading(false));
  }, []);

  const visible =
    statusFilter === "ALL"
      ? appointments
      : appointments.filter((item) => item.status === statusFilter);

  return (
    <div className="relative space-y-6">
      <LiquidDropBackdrop subtle />
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-hand text-xl text-amber-200">past visits &amp; follow-ups</p>
          <h1 className="font-display text-2xl font-bold text-white">
            Appointment <ScribbleUnderline color="#22d3ee">History</ScribbleUnderline>
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Completed, cancelled, and past consultations across your local doctors.
          </p>
        </div>

        <select
          aria-label="Filter history status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-white/15 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-100"
        >
          <option value="ALL">All past statuses</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="REJECTED">Rejected</option>
          <option value="NO_SHOW">No show</option>
        </select>
      </div>

      {errorMessage && (
        <div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/15 p-3 text-sm text-rose-200">
          {errorMessage}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-400">Loading past visits...</p>
      ) : visible.length === 0 ? (
        <div className="glass-dark rounded-2xl border border-dashed border-white/15 p-8 text-center">
          <History className="mx-auto h-7 w-7 text-cyan-300/70" />
          <p className="mt-2 text-sm text-slate-300">No past appointments recorded yet.</p>
          <Link
            to="/doctors"
            className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-cyan-300 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-200"
          >
            Find a Doctor
          </Link>
        </div>
      ) : (
        <div className="relative z-10 space-y-3">
          {visible.map((appt) => (
            <article key={appt.id} className="glass-dark rounded-2xl p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-white">{appt.doctor_name}</h2>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass(appt.status)}`}
                    >
                      {appt.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-300">
                    {appt.doctor_specialization || "Consultation"} · {appt.chamber_name} (
                    {appt.chamber_city})
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                    <CalendarClock className="h-3.5 w-3.5 text-cyan-300" />
                    {new Date(appt.slot_start).toLocaleString()}
                  </p>
                  {appt.cancellation_reason && (
                    <p className="mt-1 text-xs text-rose-300">
                      Note: {appt.cancellation_reason}
                    </p>
                  )}
                </div>

                {appt.status === "COMPLETED" && (
                  <Link
                    to="/patient/prescriptions"
                    className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/30 bg-cyan-400/10 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/20"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    View prescriptions
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
