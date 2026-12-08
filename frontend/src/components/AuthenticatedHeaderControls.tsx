import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export function AuthenticatedHeaderControls() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex items-center gap-3">
      {user && <span className="text-xs text-slate-500">{user.email}</span>}
      <button
        type="button"
        onClick={handleLogout}
        className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
      >
        Sign out
      </button>
    </div>
  );
}
