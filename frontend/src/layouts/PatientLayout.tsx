import { Link, Outlet } from "react-router-dom";
import { APP_CONFIG } from "../app/config";
import { AuthenticatedHeaderControls } from "../components/AuthenticatedHeaderControls";

export function PatientLayout() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="border-b border-teal-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <Link to="/patient/dashboard" className="text-lg font-bold text-slate-900">
              {APP_CONFIG.appName}
            </Link>
            <span className="rounded bg-teal-100 px-2 py-0.5 text-xs font-medium text-teal-800">
              Patient
            </span>
          </div>
          <nav aria-label="Patient navigation" className="flex items-center gap-4 text-sm">
            <Link to="/patient/dashboard" className="text-slate-600 hover:text-slate-900">
              Dashboard
            </Link>
            <Link to="/patient/profile" className="text-slate-600 hover:text-slate-900">
              Profile
            </Link>
            <Link to="/patient/appointments" className="text-slate-600 hover:text-slate-900">
              Appointments
            </Link>
            <Link to="/doctors" className="text-slate-600 hover:text-slate-900">
              Doctors
            </Link>
            <Link to="/medfind" className="text-slate-600 hover:text-slate-900">
              MedFind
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
