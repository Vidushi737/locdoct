import { useEffect, useState } from "react";
import { Bell, LogOut } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getUnreadNotificationCount } from "../services/notificationsService";

export function AuthenticatedHeaderControls() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      return undefined;
    }
    let cancelled = false;
    const refresh = () => {
      getUnreadNotificationCount()
        .then((count) => {
          if (!cancelled) {
            setUnreadCount(count);
          }
        })
        .catch(() => {});
    };
    refresh();
    const timer = window.setInterval(refresh, 60000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user]);

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex items-center gap-2">
      {user && (
        <Link
          to={user.role === "DOCTOR" ? "/doctor/notifications" : "/patient/notifications"}
          aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
          className="relative inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/70 bg-white/75 text-slate-600 shadow-sm transition hover:bg-white hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 inline-flex min-w-[1.1rem] items-center justify-center rounded-full bg-teal-600 px-1 text-[10px] font-bold text-white">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Link>
      )}
      {user && (
        <span className="hidden max-w-[13rem] truncate rounded-full border border-white/70 bg-white/60 px-3 py-1 text-[11px] font-medium text-slate-500 sm:inline">
          {user.email}
        </span>
      )}
      <button
        type="button"
        onClick={handleLogout}
        aria-label="Sign out"
        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/70 px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
      >
        <LogOut className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Sign out</span>
      </button>
    </div>
  );
}
