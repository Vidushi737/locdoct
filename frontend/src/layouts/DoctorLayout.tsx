import { HeartPulse } from "lucide-react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { APP_CONFIG } from "../app/config";
import { AuthenticatedHeaderControls } from "../components/AuthenticatedHeaderControls";
import { ScrollToTop } from "../components/ScrollToTop";

const doctorNav = [
  { to: "/doctor/dashboard", label: "Dashboard" },
  { to: "/doctor/onboarding", label: "Profile" },
  { to: "/doctor/chambers", label: "Chambers" },
  { to: "/doctor/schedules", label: "Schedules" },
  { to: "/doctor/appointments", label: "Appointments" },
  { to: "/doctor/consultations", label: "Consultations" },
  { to: "/doctor/patients", label: "Patients" },
  { to: "/medfind", label: "MedFind" },
  { to: "/doctor/notifications", label: "Notifications" },
  { to: "/status", label: "Status" },
];

function navClass(isActive: boolean): string {
  return [
    "whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
    isActive
      ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100"
      : "text-slate-600 hover:bg-white/80 hover:text-slate-900",
  ].join(" ");
}

export function DoctorLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <ScrollToTop />
      <header className="sticky top-0 z-40 border-b border-white/60 bg-white/75 shadow-[0_10px_40px_-30px_rgba(15,23,42,0.4)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Link
            to="/doctor/dashboard"
            className="flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-600/20">
              <HeartPulse className="h-5 w-5" />
            </span>
            <span className="text-base font-extrabold tracking-tight text-slate-900">
              {APP_CONFIG.appName}
            </span>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-700 ring-1 ring-indigo-100">
              Doctor
            </span>
          </Link>

          <nav
            aria-label="Doctor navigation"
            className="order-last flex w-full items-center gap-1 overflow-x-auto pb-0.5 md:order-none md:ml-auto md:w-auto md:overflow-visible md:pb-0"
          >
            {doctorNav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => navClass(isActive)}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto md:ml-0">
            <AuthenticatedHeaderControls />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:py-10">
        <Outlet />
      </main>
    </div>
  );
}
