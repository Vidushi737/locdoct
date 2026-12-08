import { Link, Outlet } from "react-router-dom";
import { APP_CONFIG } from "../app/config";
import { AuthenticatedHeaderControls } from "../components/AuthenticatedHeaderControls";

export function DoctorLayout() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="border-b border-indigo-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <Link to="/doctor/dashboard" className="text-lg font-bold text-slate-900">
              {APP_CONFIG.appName}
            </Link>
            <span className="rounded bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-800">
              Doctor
            </span>
          </div>
          <nav aria-label="Doctor navigation" className="flex items-center gap-4 text-sm">
            <Link to="/doctor/dashboard" className="text-slate-600 hover:text-slate-900">
              Dashboard
            </Link>
            <Link to="/doctor/onboarding" className="text-slate-600 hover:text-slate-900">
              Onboarding &amp; Profile
            </Link>
            <Link to="/doctor/chambers" className="text-slate-600 hover:text-slate-900">
              Chambers
            </Link>
            <Link to="/doctor/schedules" className="text-slate-600 hover:text-slate-900">
              Schedules
            </Link>
            <Link to="/doctor/appointments" className="text-slate-600 hover:text-slate-900">
              Appointments
            </Link>
            <Link to="/status" className="text-slate-600 hover:text-slate-900">
              System Status
            </Link>
            <AuthenticatedHeaderControls />
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
