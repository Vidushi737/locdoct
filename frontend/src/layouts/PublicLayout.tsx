import { Link, Outlet } from "react-router-dom";
import { APP_CONFIG } from "../app/config";
import { useAuth } from "../context/AuthContext";

export function PublicLayout() {
  const { isAuthenticated, user } = useAuth();
  const dashboardPath = user?.role === "DOCTOR" ? "/doctor/dashboard" : "/patient/dashboard";

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/" className="text-lg font-bold tracking-tight text-slate-900">
            {APP_CONFIG.appName}
          </Link>
          <nav aria-label="Public navigation" className="flex items-center gap-5 text-sm">
            <Link to="/doctors" className="text-slate-600 hover:text-slate-900">
              Find Doctors
            </Link>
            <Link to="/medfind" className="text-slate-600 hover:text-slate-900">
              MedFind
            </Link>
            <Link to="/status" className="text-slate-600 hover:text-slate-900">
              System Status
            </Link>
            {isAuthenticated ? (
              <Link
                to={dashboardPath}
                className="rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800"
              >
                Dashboard
              </Link>
            ) : (
              <div className="flex items-center gap-3">
                <Link to="/register/patient" className="text-slate-600 hover:text-slate-900">
                  Register
                </Link>
                <Link
                  to="/login"
                  className="rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800"
                >
                  Sign in
                </Link>
              </div>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
