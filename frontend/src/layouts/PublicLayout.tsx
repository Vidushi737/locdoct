import { useEffect, useState } from "react";
import {
  Activity,
  CalendarDays,
  HeartPulse,
  House,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Pill,
  Search,
  ShieldCheck,
  Stethoscope,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { APP_CONFIG } from "../app/config";
import { useAuth } from "../context/AuthContext";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  badge?: string;
}

const primaryNav: NavItem[] = [
  { to: "/", label: "Home", icon: House, end: true },
  { to: "/doctors", label: "Find doctors", icon: Search },
  { to: "/medfind", label: "MedFind", icon: Pill, badge: "Soon" },
  { to: "/status", label: "System status", icon: Activity },
];

function navLinkClass(isActive: boolean): string {
  return [
    "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500",
    isActive
      ? "bg-teal-50 text-teal-700"
      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
  ].join(" ");
}

function navIconClass(isActive: boolean): string {
  return [
    "h-5 w-5 shrink-0 transition",
    isActive ? "text-teal-600" : "text-slate-400 group-hover:text-slate-600",
  ].join(" ");
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const dashboardPath = user?.role === "DOCTOR" ? "/doctor/dashboard" : "/patient/dashboard";

  const handleLogout = async () => {
    await logout();
    onNavigate?.();
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 py-6">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm shadow-teal-600/20">
          <HeartPulse className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <Link
            to="/"
            onClick={onNavigate}
            className="block truncate text-lg font-bold tracking-tight text-slate-900"
          >
            {APP_CONFIG.appName}
          </Link>
          <p className="truncate text-[11px] font-medium uppercase tracking-[0.18em] text-slate-400">
            Local care, honestly
          </p>
        </div>
      </div>

      <nav aria-label="Public navigation" className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        <p className="px-3 pb-2 pt-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
          Explore
        </p>
        {primaryNav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) => navLinkClass(isActive)}
          >
            {({ isActive }) => (
              <>
                <item.icon className={navIconClass(isActive)} />
                <span>{item.label}</span>
                {item.badge && (
                  <span className="ml-auto rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 ring-1 ring-amber-100">
                    {item.badge}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}

        {isAuthenticated && (
          <>
            <p className="px-3 pb-2 pt-6 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
              Workspace
            </p>
            <NavLink
              to={dashboardPath}
              onClick={onNavigate}
              className={({ isActive }) => navLinkClass(isActive)}
            >
              {({ isActive }) => (
                <>
                  <LayoutDashboard className={navIconClass(isActive)} />
                  <span>Dashboard</span>
                </>
              )}
            </NavLink>
            <NavLink
              to={user?.role === "DOCTOR" ? "/doctor/appointments" : "/patient/appointments"}
              onClick={onNavigate}
              className={({ isActive }) => navLinkClass(isActive)}
            >
              {({ isActive }) => (
                <>
                  <CalendarDays className={navIconClass(isActive)} />
                  <span>Appointments</span>
                </>
              )}
            </NavLink>
          </>
        )}
      </nav>

      <div className="border-t border-slate-100 p-3">
        {isAuthenticated ? (
          <div className="rounded-2xl bg-slate-50 p-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-600 text-sm font-semibold text-white">
                {(user?.email ?? "?").slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-800">{user?.email}</p>
                <p className="text-[11px] text-slate-500">
                  {user?.role === "DOCTOR" ? "Doctor account" : "Patient account"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        ) : (
          <div className="rounded-2xl bg-gradient-to-br from-teal-50 to-emerald-50 p-4 ring-1 ring-teal-100">
            <div className="flex items-center gap-2 text-teal-700">
              <ShieldCheck className="h-4 w-4" />
              <p className="text-xs font-semibold">Care you can trust</p>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Verified doctors, real availability, no fake confirmations.
            </p>
            <div className="mt-3 grid gap-2">
              <Link
                to="/register/patient"
                onClick={onNavigate}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-teal-700"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Patient sign up
              </Link>
              <Link
                to="/register/doctor"
                onClick={onNavigate}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-teal-200 bg-white px-3 py-2 text-xs font-semibold text-teal-700 transition hover:bg-teal-50"
              >
                <Stethoscope className="h-3.5 w-3.5" />
                Doctor sign up
              </Link>
              <Link
                to="/login"
                onClick={onNavigate}
                className="flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-500 transition hover:text-slate-800"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign in
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function PublicLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  return (
    <div className="min-h-screen bg-slate-50">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-72 border-r border-slate-200 bg-white lg:block">
        <SidebarContent />
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
        <Link to="/" className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white">
            <HeartPulse className="h-5 w-5" />
          </span>
          <span className="text-base font-bold tracking-tight text-slate-900">
            {APP_CONFIG.appName}
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={mobileOpen}
          aria-controls="mobile-navigation"
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
        >
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileOpen(false)}
            className="absolute inset-0 h-full w-full bg-slate-900/40 backdrop-blur-sm"
          />
          <aside
            id="mobile-navigation"
            className="absolute inset-y-0 left-0 w-[min(20rem,85vw)] bg-white shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-72">
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
