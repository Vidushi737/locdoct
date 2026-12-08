import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useSearchParams } from "react-router-dom";
import { verifyEmailSchema, type VerifyEmailFormValues } from "../../schemas/authSchema";
import { verifyEmail } from "../../services/authService";
import type { NormalizedApiError } from "../../types/api";

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<VerifyEmailFormValues>({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: {
      token: searchParams.get("token") || "",
    },
  });

  const onSubmit = async (values: VerifyEmailFormValues) => {
    setServerError(null);
    setStatusMessage(null);
    try {
      const resp = await verifyEmail(values);
      setStatusMessage(resp.message);
    } catch (err) {
      const apiErr = err as NormalizedApiError;
      setServerError(apiErr.message || "Email verification failed.");
    }
  };

  return (
    <section className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold text-slate-900">Verify Email</h1>
      <p className="mt-1 text-sm text-slate-600">
        Confirm your email address using your verification token.
      </p>

      {statusMessage && (
        <div
          role="status"
          className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
        >
          {statusMessage}{" "}
          <Link to="/login" className="font-medium underline">
            Continue
          </Link>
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
          <label htmlFor="token" className="block text-sm font-medium text-slate-700">
            Verification token
          </label>
          <input
            id="token"
            type="text"
            {...register("token")}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
          />
          {errors.token && <p className="mt-1 text-xs text-red-600">{errors.token.message}</p>}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {isSubmitting ? "Verifying..." : "Verify email"}
        </button>
      </form>
    </section>
  );
}
