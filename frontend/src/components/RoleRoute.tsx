import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import type { UserRole } from "../types/api";

interface RoleRouteProps {
  allowedRole: UserRole;
}

export function RoleRoute({ allowedRole }: RoleRouteProps) {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== allowedRole) {
    const target = user.role === "DOCTOR" ? "/doctor/dashboard" : "/patient/dashboard";
    return <Navigate to={target} replace />;
  }

  return <Outlet />;
}
