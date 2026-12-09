import { useState } from "react";
import { KeyRound, LogOut, ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { LiquidDropBackdrop } from "../../components/LiquidDrops";
import { useAuth } from "../../context/AuthContext";
import * as authService from "../../services/authService";
import type { NormalizedApiError } from "../../types/api";

export function AccountSettingsPage() {
  const { user, logoutAll } = useAuth();
  const navigate = useNavigate();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleRequestReset = async () => {
    if (!user?.email) return;
    setBusy(true);
    setFeedback(null);
    setErrorMessage(null);
    try {
      const resp = await authService.forgotPassword({ email: user.email });
      setFeedback(resp.message || "Password reset instructions issued.");
    } catch (err) {
      setErrorMessage((err as NormalizedApiError).message || "Could not start password reset.");
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutAll = async () => {
    await logoutAll();
    navigate("/login", { replace: true });
  };

  return (
    <div className="relative space-y-6">
      <LiquidDropBackdrop subtle />
      <div className="relative z-10">
        <p className="font-hand text-xl text-amber-200">account &amp; security</p>
        <h1 className="font-display text-2xl font-bold text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-300">
          Review your server-verified role, session security, and password controls.
        </p>
      </div>

      {feedback && (
        <div role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 p-3 text-sm text-emerald-200">
          {feedback}
        </div>
      )}
      {errorMessage && (
        <div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/15 p-3 text-sm text-rose-200">
          {errorMessage}
        </div>
      )}

      <div className="glass-dark relative z-10 grid gap-5 rounded-3xl p-6 sm:grid-cols-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Email</p>
          <p className="mt-1 text-sm font-semibold text-white">{user?.email ?? "-"}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Phone</p>
          <p className="mt-1 text-sm font-semibold text-white">{user?.phone ?? "-"}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Account Role (Backend Enforced)
          </p>
          <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-cyan-300/15 px-3 py-0.5 text-xs font-bold text-cyan-200 ring-1 ring-cyan-300/30">
            <ShieldCheck className="h-3.5 w-3.5" />
            {user?.role ?? "UNKNOWN"}
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Member Since
          </p>
          <p className="mt-1 text-sm text-slate-300">
            {user?.created_at ? new Date(user.created_at).toLocaleDateString() : "-"}
          </p>
        </div>
      </div>

      <div className="glass-dark relative z-10 flex flex-wrap gap-3 rounded-3xl p-6">
        <button
          type="button"
          onClick={handleRequestReset}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-semibold text-slate-100 transition hover:bg-white/10 disabled:opacity-50"
        >
          <KeyRound className="h-4 w-4 text-cyan-300" />
          Request password reset
        </button>

        <button
          type="button"
          onClick={handleLogoutAll}
          className="inline-flex items-center gap-2 rounded-full border border-rose-400/30 bg-rose-500/15 px-5 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
        >
          <LogOut className="h-4 w-4" />
          Sign out all devices
        </button>
      </div>
    </div>
  );
}
