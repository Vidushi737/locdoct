import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { registerSchema, type RegisterFormValues } from "../schemas/authSchema";
import type { AuthUser, NormalizedApiError } from "../types/api";

interface RegisterFormProps {
  title: string;
  subtitle: string;
  submitLabel: string;
  alternateLinkTo: string;
  alternateLinkLabel: string;
  onRegister: (values: RegisterFormValues) => Promise<AuthUser>;
  onNeonRegister?: (values: RegisterFormValues) => Promise<AuthUser>;
  redirectTo: string;
}

export function RegisterForm({
  title,
  subtitle,
  submitLabel,
  alternateLinkTo,
  alternateLinkLabel,
  onRegister,
  onNeonRegister,
  redirectTo,
}: RegisterFormProps) {
  const { neonAuthEnabled } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const [isNeonSubmitting, setIsNeonSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
    try {
      await onRegister(values);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const apiErr = err as NormalizedApiError;
      setServerError(apiErr.message || "Registration failed.");
    }
  };

  const onNeonSubmit = async (values: RegisterFormValues) => {
    if (!onNeonRegister) return;
    setServerError(null);
    setIsNeonSubmitting(true);
    try {
      await onNeonRegister(values);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const apiErr = err as Partial<NormalizedApiError> & { message?: string };
      setServerError(apiErr.message || "Neon Auth registration failed.");
    } finally {
      setIsNeonSubmitting(false);
    }
  };

  return (
    <section className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold text-slate-900">{title}</h1>
      <p className="mt-1 text-sm text-slate-600">{subtitle}</p>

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
          <label htmlFor="full_name" className="block text-sm font-medium text-slate-700">
            Full name
          </label>
          <input
            id="full_name"
            type="text"
            autoComplete="name"
            {...register("full_name")}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          {errors.full_name && (
            <p className="mt-1 text-xs text-red-600">{errors.full_name.message}</p>
          )}
        </div>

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
          <label htmlFor="phone" className="block text-sm font-medium text-slate-700">
            Phone number
          </label>
          <input
            id="phone"
            type="tel"
            autoComplete="tel"
            placeholder="+919876543210"
            {...register("phone")}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          {errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone.message}</p>}
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-medium text-slate-700">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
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
          {isSubmitting ? "Creating account..." : submitLabel}
        </button>

        {neonAuthEnabled && onNeonRegister && (
          <button
            type="button"
            onClick={handleSubmit(onNeonSubmit)}
            disabled={isSubmitting || isNeonSubmitting}
            className="w-full rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            {isNeonSubmitting ? "Creating Neon Auth account..." : "Register with Neon Auth"}
          </button>
        )}
      </form>

      <div className="mt-4 flex items-center justify-between text-xs text-slate-600">
        <Link to="/login" className="hover:underline">
          Already have an account? Sign in
        </Link>
        <Link to={alternateLinkTo} className="hover:underline">
          {alternateLinkLabel}
        </Link>
      </div>
    </section>
  );
}
