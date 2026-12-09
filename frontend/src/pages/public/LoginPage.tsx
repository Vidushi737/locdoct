import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { loginSchema, type LoginFormValues } from "../../schemas/authSchema";
import type { NormalizedApiError } from "../../types/api";

export function LoginPage() {
  const { login, loginWithNeonAuth, neonAuthEnabled, sessionExpired, clearSessionExpired } =
    useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [serverError, setServerError] = useState<string | null>(null);
  const [isNeonSubmitting, setIsNeonSubmitting] = useState(false);

  const isExpiredReason = searchParams.get("reason") === "session_expired" || sessionExpired;
  const nextParam = searchParams.get("next");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const finishSignIn = (role: "PATIENT" | "DOCTOR") => {
    const fallback = role === "DOCTOR" ? "/doctor/dashboard" : "/patient/dashboard";
    const safeNext =
      nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")
        ? nextParam
        : fallback;
    navigate(safeNext, { replace: true });
  };

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    clearSessionExpired();
    try {
      const user = await login(values);
      finishSignIn(user.role);
    } catch (err) {
      const apiErr = err as NormalizedApiError;
      setServerError(apiErr.message || "Invalid email or password.");
    }
  };

  const onNeonSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    clearSessionExpired();
    setIsNeonSubmitting(true);
    try {
      const user = await loginWithNeonAuth(values);
      finishSignIn(user.role);
    } catch (err) {
      const apiErr = err as Partial<NormalizedApiError> & { message?: string };
      setServerError(apiErr.message || "Neon Auth sign-in failed.");
    } finally {
      setIsNeonSubmitting(false);
    }
  };

  return (
    <section className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold text-slate-900">Sign in to LOCDOCT</h1>
      <p className="mt-1 text-sm text-slate-600">
        Access your Patient or Doctor workspace.
      </p>

      {isExpiredReason && (
        <div
          role="status"
          className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        >
          Your session has expired. Please sign in again.
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-4">
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-700">
            Email address
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            {...register("email")}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-medium text-slate-700">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            {...register("password")}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          {errors.password && (
            <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting || isNeonSubmitting}
          className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {isSubmitting ? "Signing in..." : "Sign in"}
        </button>

        {neonAuthEnabled && (
          <button
            type="button"
            onClick={handleSubmit(onNeonSubmit)}
            disabled={isSubmitting || isNeonSubmitting}
            className="w-full rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            {isNeonSubmitting ? "Signing in with Neon Auth..." : "Sign in with Neon Auth"}
          </button>
        )}
      </form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <Link to="/forgot-password" className="hover:underline">
          Forgot password?
        </Link>
        <div className="flex gap-3">
          <Link to="/register" className="font-semibold text-cyan-300 hover:underline">
            Create account
          </Link>
          <Link to="/register/patient" className="hover:underline">
            Patient
          </Link>
          <Link to="/register/doctor" className="hover:underline">
            Doctor
          </Link>
        </div>
      </div>
    </section>
  );
}
