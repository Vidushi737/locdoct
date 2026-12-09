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
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400",
    isActive
      ? "bg-cyan-300/15 text-cyan-200 ring-1 ring-cyan-300/30"
      : "text-slate-400 hover:bg-white/10 hover:text-white",
  ].join(" ");
}

export function PatientLayout() {
  const location = useLocation();

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-[#05070d] text-slate-100">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute inset-0 bg-grid-dark opacity-50 [mask-image:radial-gradient(ellipse_at_center,black_15%,transparent_80%)]" />
        <div className="absolute -top-40 right-[-8%] h-[34rem] w-[34rem] rounded-full bg-teal-500/10 blur-[120px]" />
        <div className="absolute bottom-[-15%] left-[-10%] h-[30rem] w-[30rem] rounded-full bg-cyan-500/10 blur-[120px]" />
      </div>
      <ScrollToTop />
      <header className="glass-dark sticky top-0 z-40 border-b border-white/10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Link
            to="/patient/dashboard"
            className="flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-cyan-400 text-slate-950 shadow-md shadow-cyan-500/20">
              <HeartPulse className="h-5 w-5" />
            </span>
            <span className="text-base font-extrabold tracking-tight text-white">
              {APP_CONFIG.appName}
            </span>
            <span className="rounded-full bg-cyan-300/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-cyan-200 ring-1 ring-cyan-300/30">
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

      <main className="locdoct-dark-surface mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:py-10">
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
