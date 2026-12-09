import { useEffect, useState } from "react";
import { ArrowRight, Building2, CalendarClock, CalendarDays, Users } from "lucide-react";
import { Link } from "react-router-dom";
import AnimatedContent from "../../components/AnimatedContent";
import { LiquidDropBackdrop } from "../../components/LiquidDrops";
import { ScribbleUnderline } from "../../components/ScribbleDecoration";
import { useOptionalAuth } from "../../context/AuthContext";
import { fetchDoctorDashboard } from "../../services/appointmentService";
import type { DoctorDashboard } from "../../types/api";

export function DoctorDashboardPage() {
  const auth = useOptionalAuth();
  const [dashboard, setDashboard] = useState<DoctorDashboard | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDoctorDashboard()
      .then((data) => setDashboard(data))
      .catch(() => setDashboard(null))
      .finally(() => setLoading(false));
  }, []);

  const doctorGreetingName = auth?.user?.email?.split("@")[0] ?? "Doctor";

  return (
    <div className="relative space-y-6">
      <LiquidDropBackdrop subtle />

      <AnimatedContent
        trigger="mount"
        distance={20}
        duration={0.65}
        blur={4}
        className="relative z-10 overflow-hidden rounded-3xl border border-violet-300/25 bg-gradient-to-br from-[#141029] via-[#121633] to-[#0a1324] p-6 shadow-[0_24px_60px_-32px_rgba(167,139,250,0.4)] sm:p-8"
      >
        <div className="space-y-4">
          <p className="font-hand text-2xl text-amber-200">
            welcome back, {doctorGreetingName}
          </p>
          <div>
            <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
              <ScribbleUnderline color="#a78bfa">Doctor Dashboard</ScribbleUnderline>
            </h1>
            <p className="mt-2 text-sm text-slate-300">
              Daily overview across your independent clinic chambers, availability, and patient
              inbox.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <Link
              to="/doctor/appointments"
              className="inline-flex items-center gap-1.5 rounded-full bg-violet-300 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-violet-200"
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Appointment Inbox
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              to="/doctor/schedules"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
            >
              <CalendarClock className="h-3.5 w-3.5 text-cyan-300" />
              Configure Schedules
            </Link>
            <Link
              to="/doctor/chambers"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
            >
              <Building2 className="h-3.5 w-3.5 text-violet-300" />
              Manage Chambers
            </Link>
            <Link
              to="/doctor/onboarding"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
            >
              Onboarding &amp; Verification
            </Link>
          </div>
        </div>
      </AnimatedContent>

      {loading ? (
        <p className="text-sm text-slate-400">Loading practice summary...</p>
      ) : (
        dashboard && (
          <div className="relative z-10 space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="glass-dark rounded-2xl p-4 transition hover:-translate-y-0.5">
                <p className="text-xs text-slate-400">Today</p>
                <p className="mt-1 text-2xl font-extrabold text-white">
                  {dashboard.counts.today_count}
                </p>
              </div>
              <div className="glass-dark rounded-2xl p-4 transition hover:-translate-y-0.5">
                <p className="text-xs text-slate-400">Pending Requests</p>
                <p className="mt-1 text-2xl font-extrabold text-amber-300">
                  {dashboard.counts.pending_count}
                </p>
              </div>
              <div className="glass-dark rounded-2xl p-4 transition hover:-translate-y-0.5">
                <p className="text-xs text-slate-400">Upcoming</p>
                <p className="mt-1 text-2xl font-extrabold text-cyan-300">
                  {dashboard.counts.upcoming_count}
                </p>
              </div>
              <div className="glass-dark rounded-2xl p-4 transition hover:-translate-y-0.5">
                <p className="text-xs text-slate-400">Completed</p>
                <p className="mt-1 text-2xl font-extrabold text-emerald-300">
                  {dashboard.counts.total_completed}
                </p>
              </div>
              <div className="glass-dark rounded-2xl p-4 transition hover:-translate-y-0.5">
                <p className="text-xs text-slate-400">Total Patients</p>
                <p className="mt-1 flex items-center gap-1.5 text-2xl font-extrabold text-violet-300">
                  <Users className="h-5 w-5" />
                  {dashboard.counts.total_patients}
                </p>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="glass-dark space-y-3 rounded-2xl p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-white">Pending Requests</h2>
                  <Link to="/doctor/appointments" className="text-xs font-semibold text-violet-300 hover:underline">
                    Open Inbox &rarr;
                  </Link>
                </div>
                {dashboard.pending.length === 0 ? (
                  <p className="text-xs text-slate-400">No pending requests.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {dashboard.pending.slice(0, 5).map((item) => (
                      <li
                        key={item.id}
                        className="flex justify-between rounded-xl border border-white/10 bg-white/5 p-3"
                      >
                        <div>
                          <strong className="text-white">{item.patient_name}</strong>
                          <p className="text-slate-400">{item.chamber_name}</p>
                        </div>
                        <span className="text-slate-300">
                          {new Date(item.slot_start).toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="glass-dark space-y-3 rounded-2xl p-5">
                <h2 className="text-base font-semibold text-white">Recent Activity</h2>
                {dashboard.recent_activity.length === 0 ? (
                  <p className="text-xs text-slate-400">No appointment activity recorded yet.</p>
                ) : (
                  <ul className="space-y-2 text-xs text-slate-300">
                    {dashboard.recent_activity.slice(0, 6).map((act) => (
                      <li key={act.id} className="rounded-xl border border-white/10 bg-white/5 p-2.5">
                        <strong className="text-white">{act.patient_name}</strong> ({act.chamber_name}
                        ): {act.from_status ?? "NEW"} &rarr;{" "}
                        <strong className="text-cyan-300">{act.to_status}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )
      )}
    </div>
  );
}
