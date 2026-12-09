import { useEffect, useState, type ReactNode } from "react";
import {
  HeartPulse,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  type LucideIcon,
} from "lucide-react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { APP_CONFIG } from "../app/config";
import { useAuth } from "../context/AuthContext";
import AnimatedContent from "./AnimatedContent";
import { AuthenticatedHeaderControls } from "./AuthenticatedHeaderControls";
import { ScrollToTop } from "./ScrollToTop";

export interface PortalNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

interface RolePortalShellProps {
  roleLabel: "Patient" | "Doctor";
  accent: "cyan" | "violet";
  homePath: string;
  navLabel: "Patient navigation" | "Doctor navigation";
  navItems: PortalNavItem[];
  children: ReactNode;
}

export function RolePortalShell({
  roleLabel,
  accent,
  homePath,
  navLabel,
  navItems,
  children,
}: RolePortalShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const isCyan = accent === "cyan";

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-[#05070d] text-slate-100">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute inset-0 bg-grid-dark opacity-50 [mask-image:radial-gradient(ellipse_at_center,black_15%,transparent_80%)]" />
        <div
          className={`absolute -top-40 right-[-8%] h-[34rem] w-[34rem] rounded-full blur-[120px] ${
            isCyan ? "bg-teal-500/10" : "bg-violet-500/12"
          }`}
        />
        <div className="absolute bottom-[-15%] left-[-10%] h-[30rem] w-[30rem] rounded-full bg-cyan-500/10 blur-[120px]" />
      </div>

      <ScrollToTop />

      <header className="glass-dark sticky top-0 z-40 border-b border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? "Close sidebar" : "Open sidebar"}
              aria-expanded={mobileOpen}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10 lg:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>

            <Link
              to={homePath}
              className="flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-xl text-slate-950 shadow-md ${
                  isCyan
                    ? "bg-gradient-to-br from-teal-400 to-cyan-400 shadow-cyan-500/20"
                    : "bg-gradient-to-br from-indigo-400 to-violet-500 shadow-indigo-500/20"
                }`}
              >
                <HeartPulse className="h-5 w-5" />
              </span>
              <span className="text-base font-extrabold tracking-tight text-white">
                {APP_CONFIG.appName}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ring-1 ${
                  isCyan
                    ? "bg-cyan-300/15 text-cyan-200 ring-cyan-300/30"
                    : "bg-violet-400/20 text-violet-200 ring-violet-300/30"
                }`}
              >
                {roleLabel}
              </span>
            </Link>
          </div>

          <AuthenticatedHeaderControls />
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col lg:flex-row">
        <aside
          className={[
            "glass-dark border-b border-white/10 lg:sticky lg:top-[61px] lg:h-[calc(100vh-61px)] lg:shrink-0 lg:border-b-0 lg:border-r lg:border-white/10",
            mobileOpen ? "block" : "hidden lg:block",
            collapsed ? "lg:w-20" : "lg:w-64",
            "transition-all duration-200",
          ].join(" ")}
        >
          <div className="flex h-full flex-col justify-between p-3">
            <div className="space-y-2">
              <div className="hidden items-center justify-between px-2 pb-1 lg:flex">
                {!collapsed && (
                  <span className="font-hand text-lg text-amber-200/90">
                    {roleLabel} workspace
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setCollapsed((prev) => !prev)}
                  aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                  className="ml-auto inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  {collapsed ? (
                    <PanelLeftOpen className="h-3.5 w-3.5" />
                  ) : (
                    <PanelLeftClose className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              <nav aria-label={navLabel} className="grid gap-1 sm:grid-cols-2 lg:grid-cols-1">
                {navItems.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      [
                        "flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400",
                        isActive
                          ? isCyan
                            ? "bg-cyan-300/15 text-cyan-200 ring-1 ring-cyan-300/30"
                            : "bg-violet-400/20 text-violet-200 ring-1 ring-violet-300/35"
                          : "text-slate-400 hover:bg-white/10 hover:text-white",
                      ].join(" ")
                    }
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className={collapsed ? "lg:hidden" : ""}>{item.label}</span>
                  </NavLink>
                ))}
              </nav>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="mt-3 flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-rose-400/35 hover:bg-rose-500/15 hover:text-rose-200"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span className={collapsed ? "lg:hidden" : ""}>Logout</span>
            </button>
          </div>
        </aside>

        <main className="locdoct-dark-surface min-w-0 flex-1 px-4 py-7 sm:px-6 lg:px-8">
          <AnimatedContent
            key={location.pathname}
            trigger="mount"
            distance={14}
            duration={0.45}
            blur={3}
          >
            {children}
          </AnimatedContent>
        </main>
      </div>
    </div>
  );
}
