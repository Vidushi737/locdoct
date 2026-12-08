import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchDoctorDashboard } from "../../services/appointmentService";
import type { DoctorDashboard } from "../../types/api";

export function DoctorDashboardPage() {
  const [dashboard, setDashboard] = useState<DoctorDashboard | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDoctorDashboard()
      .then((data) => setDashboard(data))
      .catch(() => setDashboard(null))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Doctor Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            Daily overview across your independent clinic chambers, schedules, and appointment inbox.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/doctor/appointments"
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Appointment Inbox
          </Link>
          <Link
            to="/doctor/schedules"
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Configure Schedules
          </Link>
          <Link
            to="/doctor/chambers"
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Manage Chambers
          </Link>
          <Link
            to="/doctor/onboarding"
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Onboarding &amp; Verification
          </Link>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-slate-600">Loading practice summary...</p>
      ) : (
        dashboard && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Today</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {dashboard.counts.today_count}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Pending Requests</p>
                <p className="mt-1 text-2xl font-bold text-amber-700">
                  {dashboard.counts.pending_count}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Upcoming</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {dashboard.counts.upcoming_count}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Completed</p>
                <p className="mt-1 text-2xl font-bold text-emerald-700">
                  {dashboard.counts.total_completed}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Total Patients</p>
                <p className="mt-1 text-2xl font-bold text-indigo-700">
                  {dashboard.counts.total_patients}
                </p>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900">Pending Requests</h2>
                  <Link to="/doctor/appointments" className="text-xs font-medium text-indigo-700">
                    Open Inbox &rarr;
                  </Link>
                </div>
                {dashboard.pending.length === 0 ? (
                  <p className="text-xs text-slate-500">No pending requests.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {dashboard.pending.slice(0, 5).map((item) => (
                      <li
                        key={item.id}
                        className="rounded border border-slate-200 bg-slate-50 p-3 flex justify-between"
                      >
                        <div>
                          <strong className="text-slate-900">{item.patient_name}</strong>
                          <p className="text-slate-600">{item.chamber_name}</p>
                        </div>
                        <span className="text-slate-600">
                          {new Date(item.slot_start).toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
                <h2 className="text-base font-semibold text-slate-900">Recent Activity</h2>
                {dashboard.recent_activity.length === 0 ? (
                  <p className="text-xs text-slate-500">No appointment activity recorded yet.</p>
                ) : (
                  <ul className="space-y-2 text-xs text-slate-700">
                    {dashboard.recent_activity.slice(0, 6).map((act) => (
                      <li key={act.id} className="rounded border border-slate-200 bg-slate-50 p-2.5">
                        <strong>{act.patient_name}</strong> ({act.chamber_name}):{" "}
                        {act.from_status ?? "NEW"} &rarr; <strong>{act.to_status}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        )
      )}
    </div>
  );
}
