import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export function ProtectedRoute() {
  const { isAuthenticated, isLoading, sessionExpired } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="mx-auto max-w-md py-12 text-center text-sm text-slate-600">
        Restoring session...
      </div>
    );
  }

  if (!isAuthenticated) {
    const nextPath = encodeURIComponent(`${location.pathname}${location.search}`);
    const reason = sessionExpired ? "&reason=session_expired" : "";
    return <Navigate to={`/login?next=${nextPath}${reason}`} replace />;
  }

  return <Outlet />;
}
