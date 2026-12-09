import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  CalendarDays,
  ChevronDown,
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
import { ScrollToTop } from "../components/ScrollToTop";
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
  { to: "/medfind", label: "MedFind", icon: Pill },
  { to: "/status", label: "System status", icon: Activity },
];

const footerNav = [
  { to: "/doctors", label: "Find doctors" },
  { to: "/medfind", label: "MedFind" },
  { to: "/status", label: "System status" },
  { to: "/login", label: "Sign in" },
];

function Brand({ dark = false }: { dark?: boolean }) {
  return (
    <Link
      to="/"
      className="group flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2"
    >
      <span
        className={`relative flex h-10 w-10 items-center justify-center rounded-2xl shadow-lg transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105 ${
          dark
            ? "bg-gradient-to-br from-teal-300 to-cyan-400 text-slate-950 shadow-cyan-500/25"
            : "bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-teal-600/25"
        }`}
      >
        <HeartPulse className="h-5 w-5" />
        <span
          className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 bg-emerald-400 ${
            dark ? "border-[#05070d]" : "border-white"
          }`}
        />
      </span>
      <span className="min-w-0">
        <span
          className={`block text-base font-extrabold leading-tight tracking-tight ${
            dark ? "text-white" : "text-slate-900"
          }`}
        >
          {APP_CONFIG.appName}
        </span>
        <span
          className={`hidden text-[10px] font-semibold uppercase tracking-[0.18em] sm:block ${
            dark ? "text-slate-500" : "text-slate-400"
          }`}
        >
          Local care, honestly
        </span>
      </span>
    </Link>
  );
}

function navClass(isActive: boolean, dark = false): string {
  return [
    "inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition-all duration-200",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2",
    isActive
      ? dark
        ? "bg-white text-slate-950 shadow-md shadow-black/25"
        : "bg-teal-600 text-white shadow-md shadow-teal-600/25"
      : dark
        ? "text-slate-400 hover:bg-white/10 hover:text-white"
        : "text-slate-600 hover:bg-white/80 hover:text-slate-900",
  ].join(" ");
}

function DashboardButton({
  to,
  label = "Dashboard",
  dark = false,
}: {
  to: string;
  label?: string;
  dark?: boolean;
}) {
  return (
    <Link
      to={to}
      className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 ${
        dark
          ? "bg-cyan-300 text-slate-950 shadow-glow-cyan hover:bg-cyan-200"
          : "bg-gradient-to-r from-teal-600 to-emerald-500 text-white shadow-glow-teal hover:brightness-105"
      }`}
    >
      <LayoutDashboard className="h-4 w-4" />
      {label}
    </Link>
  );
}

export function PublicLayout() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const isHome = location.pathname === "/";

  const dashboardPath = user?.role === "DOCTOR" ? "/doctor/dashboard" : "/patient/dashboard";
  const appointmentsPath =
    user?.role === "DOCTOR" ? "/doctor/appointments" : "/patient/appointments";

  useEffect(() => {
    setMobileOpen(false);
    setAccountOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
        setAccountOpen(false);
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (accountRef.current && !accountRef.current.contains(target)) {
        setAccountOpen(false);
      }
      if (headerRef.current && !headerRef.current.contains(target)) {
        setMobileOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [mobileOpen]);

  const handleLogout = async () => {
    await logout();
    setAccountOpen(false);
    setMobileOpen(false);
    navigate("/login", { replace: true });
  };

  return (
    <div
      className={`flex min-h-screen flex-col overflow-x-clip ${
        isHome ? "bg-[#05070c] text-slate-100" : ""
      }`}
    >
      <ScrollToTop />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-xl focus:bg-slate-900 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      {/* Ambient background */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        {isHome ? (
          <>
            <div className="absolute -top-48 right-[-8%] h-[42rem] w-[42rem] rounded-full bg-teal-500/10 blur-[120px] animate-aurora motion-reduce:animate-none" />
            <div
              className="absolute left-[-10%] top-1/3 h-[34rem] w-[34rem] rounded-full bg-cyan-500/10 blur-[120px] animate-aurora motion-reduce:animate-none"
              style={{ animationDelay: "-6s" }}
            />
            <div className="absolute bottom-[-12%] right-1/4 h-[30rem] w-[30rem] rounded-full bg-violet-500/10 blur-[120px]" />
          </>
        ) : (
          <>
            <div className="absolute -top-48 right-[-8%] h-[38rem] w-[38rem] rounded-full bg-teal-200/35 blur-3xl animate-aurora motion-reduce:animate-none" />
            <div className="absolute left-[-10%] top-1/3 h-[30rem] w-[30rem] rounded-full bg-sky-200/30 blur-3xl animate-aurora motion-reduce:animate-none" style={{ animationDelay: "-6s" }} />
            <div className="absolute bottom-[-12%] right-1/4 h-[26rem] w-[26rem] rounded-full bg-emerald-200/25 blur-3xl" />
          </>
        )}
      </div>

      {!isHome && (
        <>
      {/* Floating glass navigation bar */}
      <header ref={headerRef} className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-6 sm:pt-4">
        <div className="mx-auto max-w-7xl">
          <div
            className={`${isHome ? "glass-dark" : "glass"} flex h-16 items-center justify-between gap-3 rounded-2xl px-3 transition-all duration-300 sm:px-4 ${
              scrolled
                ? isHome
                  ? "shadow-[0_20px_60px_-30px_rgba(0,0,0,0.9)]"
                  : "bg-white/80 shadow-[0_20px_60px_-30px_rgba(15,23,42,0.45)]"
                : ""
            }`}
          >
            <Brand dark={isHome} />

            <nav aria-label="Public navigation" className="hidden items-center gap-1 lg:flex">
              {primaryNav.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => navClass(isActive, isHome)}
                >
                  <span>{item.label}</span>
                  {item.badge && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                        isHome
                          ? "bg-amber-300/15 text-amber-200"
                          : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              ))}
            </nav>

            <div className="hidden items-center gap-2 lg:flex">
              {isAuthenticated ? (
                <>
                  <DashboardButton to={dashboardPath} dark={isHome} />
                  <div ref={accountRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setAccountOpen((open) => !open)}
                      aria-haspopup="menu"
                      aria-expanded={accountOpen}
                      aria-label="Account menu"
                      className={`flex items-center gap-2 rounded-full border py-1 pl-1 pr-2.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                        isHome
                          ? "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                          : "border-white/70 bg-white/60 text-slate-700 hover:bg-white"
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                          isHome
                            ? "bg-gradient-to-br from-cyan-300 to-teal-400 text-slate-950"
                            : "bg-gradient-to-br from-teal-500 to-emerald-600 text-white"
                        }`}
                      >
                        {(user?.email ?? "?").slice(0, 1).toUpperCase()}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${
                          isHome ? "text-slate-500" : "text-slate-400"
                        } ${accountOpen ? "rotate-180" : ""}`}
                      />
                    </button>

                    {accountOpen && (
                      <div
                        role="menu"
                        className={`${
                          isHome ? "glass-dark" : "glass-strong"
                        } absolute right-0 mt-2 w-64 animate-menu-in overflow-hidden rounded-2xl p-2`}
                      >
                        <div
                          className={`border-b px-3 pb-3 pt-2 ${
                            isHome ? "border-white/10" : "border-slate-200/70"
                          }`}
                        >
                          <p
                            className={`truncate text-sm font-semibold ${
                              isHome ? "text-white" : "text-slate-900"
                            }`}
                          >
                            {user?.email}
                          </p>
                          <p
                            className={`mt-0.5 text-xs ${
                              isHome ? "text-slate-400" : "text-slate-500"
                            }`}
                          >
                            {user?.role === "DOCTOR" ? "Doctor account" : "Patient account"}
                          </p>
                        </div>
                        <Link
                          role="menuitem"
                          to={dashboardPath}
                          onClick={() => setAccountOpen(false)}
                          className={`mt-1 flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
                            isHome
                              ? "text-slate-300 hover:bg-white/10 hover:text-white"
                              : "text-slate-700 hover:bg-teal-50 hover:text-teal-800"
                          }`}
                        >
                          <LayoutDashboard
                            className={`h-4 w-4 ${isHome ? "text-teal-300" : "text-teal-600"}`}
                          />
                          Dashboard
                        </Link>
                        <Link
                          role="menuitem"
                          to={appointmentsPath}
                          onClick={() => setAccountOpen(false)}
                          className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
                            isHome
                              ? "text-slate-300 hover:bg-white/10 hover:text-white"
                              : "text-slate-700 hover:bg-teal-50 hover:text-teal-800"
                          }`}
                        >
                          <CalendarDays
                            className={`h-4 w-4 ${isHome ? "text-teal-300" : "text-teal-600"}`}
                          />
                          Appointments
                        </Link>
                        <button
                          role="menuitem"
                          type="button"
                          onClick={handleLogout}
                          className={`mt-1 flex w-full items-center gap-2.5 rounded-xl border-t px-3 py-2 text-sm font-medium transition ${
                            isHome
                              ? "border-white/10 text-slate-400 hover:bg-rose-500/10 hover:text-rose-300"
                              : "border-slate-200/70 text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                          }`}
                        >
                          <LogOut className="h-4 w-4" />
                          Sign out
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <Link
                    to="/login"
                    className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                      isHome
                        ? "text-slate-300 hover:bg-white/10 hover:text-white"
                        : "text-slate-700 hover:bg-white/80 hover:text-slate-900"
                    }`}
                  >
                    <LogIn className={`h-4 w-4 ${isHome ? "text-slate-500" : "text-slate-400"}`} />
                    Sign in
                  </Link>
                  <Link
                    to="/register/patient"
                    className={`group inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 ${
                      isHome
                        ? "bg-cyan-300 text-slate-950 shadow-glow-cyan hover:bg-cyan-200"
                        : "bg-gradient-to-r from-teal-600 to-emerald-500 text-white shadow-glow-teal hover:brightness-105"
                    }`}
                  >
                    Get started
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileOpen((open) => !open)}
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
              aria-controls="mobile-navigation"
              className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 lg:hidden ${
                isHome
                  ? "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                  : "border-white/70 bg-white/60 text-slate-700 hover:bg-white"
              }`}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>

          {/* Mobile menu: drops down from the bar (no slide-out drawer) */}
          {mobileOpen && (
            <div
              id="mobile-navigation"
              className={`${
                isHome ? "glass-dark" : "glass-strong"
              } mt-2 animate-menu-in rounded-2xl p-3 lg:hidden`}
            >
              <nav aria-label="Mobile navigation" className="grid gap-1">
                {primaryNav.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      [
                        "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition",
                        isActive
                          ? isHome
                            ? "bg-white text-slate-950"
                            : "bg-teal-600 text-white"
                          : isHome
                            ? "text-slate-300 hover:bg-white/10 hover:text-white"
                            : "text-slate-700 hover:bg-white/80 hover:text-slate-900",
                      ].join(" ")
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <item.icon
                          className={`h-4 w-4 ${
                            isActive
                              ? isHome
                                ? "text-slate-600"
                                : "text-teal-100"
                              : isHome
                                ? "text-slate-500"
                                : "text-slate-400"
                          }`}
                        />
                        <span>{item.label}</span>
                        {item.badge && (
                          <span
                            className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                              isHome
                                ? "bg-amber-300/15 text-amber-200"
                                : "bg-amber-100 text-amber-700"
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </nav>

              <div
                className={`mt-3 border-t pt-3 ${
                  isHome ? "border-white/10" : "border-slate-200/70"
                }`}
              >
                {isAuthenticated ? (
                  <div className="space-y-2">
                    <div
                      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 ${
                        isHome ? "bg-white/5" : "bg-white/70"
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          isHome
                            ? "bg-gradient-to-br from-cyan-300 to-teal-400 text-slate-950"
                            : "bg-gradient-to-br from-teal-500 to-emerald-600 text-white"
                        }`}
                      >
                        {(user?.email ?? "?").slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`truncate text-xs font-semibold ${
                            isHome ? "text-white" : "text-slate-900"
                          }`}
                        >
                          {user?.email}
                        </p>
                        <p className={`text-[11px] ${isHome ? "text-slate-400" : "text-slate-500"}`}>
                          {user?.role === "DOCTOR" ? "Doctor account" : "Patient account"}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Link
                        to={dashboardPath}
                        onClick={() => setMobileOpen(false)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                          isHome
                            ? "bg-cyan-300 text-slate-950 hover:bg-cyan-200"
                            : "bg-teal-600 text-white hover:bg-teal-700"
                        }`}
                      >
                        <LayoutDashboard className="h-3.5 w-3.5" />
                        Dashboard
                      </Link>
                      <Link
                        to={appointmentsPath}
                        onClick={() => setMobileOpen(false)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          isHome
                            ? "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <CalendarDays className="h-3.5 w-3.5" />
                        Appointments
                      </Link>
                    </div>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                        isHome
                          ? "text-slate-400 hover:bg-rose-500/10 hover:text-rose-300"
                          : "text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                      }`}
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-2">
                    <Link
                      to="/register/patient"
                      onClick={() => setMobileOpen(false)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-semibold ${
                        isHome
                          ? "bg-cyan-300 text-slate-950 shadow-glow-cyan hover:bg-cyan-200"
                          : "bg-gradient-to-r from-teal-600 to-emerald-500 text-white shadow-glow-teal"
                      }`}
                    >
                      <UserPlus className="h-4 w-4" />
                      Patient sign up
                    </Link>
                    <div className="grid grid-cols-2 gap-2">
                      <Link
                        to="/register/doctor"
                        onClick={() => setMobileOpen(false)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          isHome
                            ? "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <Stethoscope
                          className={`h-3.5 w-3.5 ${isHome ? "text-violet-300" : "text-indigo-500"}`}
                        />
                        Doctor sign up
                      </Link>
                      <Link
                        to="/login"
                        onClick={() => setMobileOpen(false)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          isHome
                            ? "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <LogIn className={`h-3.5 w-3.5 ${isHome ? "text-teal-300" : "text-teal-600"}`} />
                        Sign in
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </header>
        </>
      )}

      <main
        id="main-content"
        className={
          isHome
            ? "flex w-full flex-1 flex-col"
            : "mx-auto w-full max-w-7xl flex-1 px-4 pb-16 pt-24 sm:px-6 sm:pt-28 lg:px-8"
        }
      >
        <Outlet />
      </main>

      {!isHome && (
        <>
      {/* Global footer */}
      <footer
        className={`border-t backdrop-blur ${
          isHome ? "border-white/10 bg-[#05070c]/80" : "border-slate-200/70 bg-white/50"
        }`}
      >
        <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
          <div>
            <Brand dark={isHome} />
            <p
              className={`mt-3 max-w-sm text-sm leading-relaxed ${
                isHome ? "text-slate-400" : "text-slate-500"
              }`}
            >
              Find verified local doctors, see live chamber availability, and book real
              appointments — without phone tag or fake confirmations.
            </p>
            <p
              className={`mt-4 inline-flex items-center gap-1.5 text-xs font-medium ${
                isHome ? "text-teal-300" : "text-teal-700"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              No fake confirmations. No synthetic availability.
            </p>
          </div>

          <div>
            <p
              className={`text-[11px] font-bold uppercase tracking-[0.18em] ${
                isHome ? "text-slate-500" : "text-slate-400"
              }`}
            >
              Explore
            </p>
            <ul className="mt-3 space-y-2">
              {footerNav.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className={`text-sm transition ${
                      isHome
                        ? "text-slate-400 hover:text-teal-300"
                        : "text-slate-600 hover:text-teal-700"
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p
              className={`text-[11px] font-bold uppercase tracking-[0.18em] ${
                isHome ? "text-slate-500" : "text-slate-400"
              }`}
            >
              Join LOCDOCT
            </p>
            <ul className="mt-3 space-y-2">
              <li>
                <Link
                  to="/register/patient"
                  className={`inline-flex items-center gap-1.5 text-sm transition ${
                    isHome
                      ? "text-slate-400 hover:text-teal-300"
                      : "text-slate-600 hover:text-teal-700"
                  }`}
                >
                  <UserPlus className={`h-3.5 w-3.5 ${isHome ? "text-teal-300" : "text-teal-600"}`} />
                  Create a patient account
                </Link>
              </li>
              <li>
                <Link
                  to="/register/doctor"
                  className={`inline-flex items-center gap-1.5 text-sm transition ${
                    isHome
                      ? "text-slate-400 hover:text-teal-300"
                      : "text-slate-600 hover:text-teal-700"
                  }`}
                >
                  <Stethoscope className={`h-3.5 w-3.5 ${isHome ? "text-violet-300" : "text-indigo-500"}`} />
                  Create a doctor account
                </Link>
              </li>
              <li>
                <Link
                  to="/status"
                  className={`inline-flex items-center gap-1.5 text-sm transition ${
                    isHome
                      ? "text-slate-400 hover:text-teal-300"
                      : "text-slate-600 hover:text-teal-700"
                  }`}
                >
                  <Activity className={`h-3.5 w-3.5 ${isHome ? "text-cyan-300" : "text-sky-600"}`} />
                  Service health
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className={`border-t ${isHome ? "border-white/10" : "border-slate-200/70"}`}>
          <div
            className={`mx-auto flex w-full max-w-7xl flex-col gap-1 px-4 py-4 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8 ${
              isHome ? "text-slate-500" : "text-slate-400"
            }`}
          >
            <p>
              © {new Date().getFullYear()} {APP_CONFIG.appName}. Built for independent local doctors
              and their patients.
            </p>
            <p className="inline-flex items-center gap-1.5">
              <HeartPulse className={`h-3.5 w-3.5 ${isHome ? "text-teal-300" : "text-teal-500"}`} />
              Care you can trust.
            </p>
          </div>
        </div>
      </footer>
        </>
      )}
    </div>
  );
}
