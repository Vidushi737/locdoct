import { HeartPulse } from "lucide-react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { APP_CONFIG } from "../app/config";
import AnimatedContent from "../components/AnimatedContent";
import { AuthenticatedHeaderControls } from "../components/AuthenticatedHeaderControls";
import { ScrollToTop } from "../components/ScrollToTop";

const patientNav = [
  { to: "/patient/dashboard", label: "Home" },
  { to: "/patient/profile", label: "Profile" },
  { to: "/patient/appointments", label: "Appointments" },
  { to: "/patient/prescriptions", label: "Prescriptions" },
  { to: "/patient/records", label: "Records" },
  { to: "/medfind", label: "MedFind" },
  { to: "/patient/notifications", label: "Notifications" },
  { to: "/doctors", label: "Doctors" },
];

function navClass(isActive: boolean): string {
  return [
    "whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500",
    isActive
      ? "bg-teal-50 text-teal-700 ring-1 ring-teal-100"
      : "text-slate-600 hover:bg-white/80 hover:text-slate-900",
  ].join(" ");
}

export function PatientLayout() {
  const location = useLocation();

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <ScrollToTop />
      <header className="sticky top-0 z-40 border-b border-white/60 bg-white/75 shadow-[0_10px_40px_-30px_rgba(15,23,42,0.4)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Link
            to="/patient/dashboard"
            className="flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-600/20">
              <HeartPulse className="h-5 w-5" />
            </span>
            <span className="text-base font-extrabold tracking-tight text-slate-900">
              {APP_CONFIG.appName}
            </span>
            <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-teal-700 ring-1 ring-teal-100">
              Patient
            </span>
          </Link>

          <nav
            aria-label="Patient navigation"
            className="order-last flex w-full items-center gap-1 overflow-x-auto pb-0.5 md:order-none md:ml-auto md:w-auto md:overflow-visible md:pb-0"
          >
            {patientNav.map((item) => (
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
        <AnimatedContent
          key={location.pathname}
          trigger="mount"
          distance={16}
          duration={0.55}
          blur={3}
        >
          <Outlet />
        </AnimatedContent>
      </main>
    </div>
  );
}
