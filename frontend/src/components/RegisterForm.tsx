import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  doctorRegisterSchema,
  registerSchema,
  type DoctorRegisterFormValues,
  type RegisterFormValues,
} from "../schemas/authSchema";
import type { AuthUser, NormalizedApiError } from "../types/api";
import { ClinicLocationPicker, type SelectedClinicLocation } from "./location/ClinicLocationPicker";

interface RegisterFormProps {
  title: string;
  subtitle: string;
  submitLabel: string;
  alternateLinkTo: string;
  alternateLinkLabel: string;
  includeDoctorFields?: boolean;
  onRegister: (values: RegisterFormValues | DoctorRegisterFormValues) => Promise<AuthUser>;
  onNeonRegister?: (values: RegisterFormValues) => Promise<AuthUser>;
  redirectTo: string;
}

export function RegisterForm({
  title,
  subtitle,
  submitLabel,
  alternateLinkTo,
  alternateLinkLabel,
  includeDoctorFields = false,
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
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<DoctorRegisterFormValues>({
    resolver: zodResolver(includeDoctorFields ? doctorRegisterSchema : registerSchema),
  });

  const clinicLat = watch("clinic_lat");
  const clinicLng = watch("clinic_lng");

  const handleClinicLocationSelect = (loc: SelectedClinicLocation) => {
    setValue("clinic_lat", loc.lat, { shouldValidate: true });
    setValue("clinic_lng", loc.lng, { shouldValidate: true });
    if (loc.formatted_address) {
      setValue("clinic_formatted_address", loc.formatted_address);
      if (!watch("clinic_address")?.trim()) {
        setValue("clinic_address", loc.address_line1 || loc.formatted_address, {
          shouldValidate: true,
        });
      }
    }
    if (loc.locality) setValue("clinic_locality", loc.locality);
    if (loc.city) setValue("clinic_city", loc.city);
    if (loc.state) setValue("clinic_state", loc.state);
    if (loc.postal_code) setValue("clinic_postal_code", loc.postal_code);
    if (loc.country) setValue("clinic_country", loc.country);
    if (loc.osm_place_id) setValue("clinic_osm_place_id", loc.osm_place_id);
  };

  const onSubmit = async (values: DoctorRegisterFormValues) => {
    setServerError(null);
    try {
      await onRegister(values);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const apiErr = err as NormalizedApiError;
      setServerError(apiErr.message || "Registration failed.");
    }
  };

  const onNeonSubmit = async (values: DoctorRegisterFormValues) => {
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
    <section
      className={`glass-dark mx-auto rounded-3xl p-6 sm:p-8 ${
        includeDoctorFields ? "max-w-2xl" : "max-w-lg"
      }`}
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="font-hand text-xl text-amber-200">
          {includeDoctorFields ? "independent doctor onboarding" : "patient registration"}
        </span>
        <Link to="/register" className="text-xs font-semibold text-cyan-300 hover:underline">
          Change role
        </Link>
      </div>
      <h1 className="text-xl font-bold text-white">{title}</h1>
      <p className="mt-1 text-sm text-slate-300">{subtitle}</p>

      {serverError && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-400/35 bg-rose-500/15 p-3 text-sm text-rose-200"
        >
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-4">
        <div>
          <label htmlFor="full_name" className="block text-sm font-medium text-slate-300">
            Full name
          </label>
          <input
            id="full_name"
            type="text"
            autoComplete="name"
            {...register("full_name")}
            className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
          />
          {errors.full_name && (
            <p className="mt-1 text-xs text-rose-300">{errors.full_name.message}</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-slate-300">
              Email address
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              {...register("email")}
              className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
            />
            {errors.email && <p className="mt-1 text-xs text-rose-300">{errors.email.message}</p>}
          </div>

          <div>
            <label htmlFor="phone" className="block text-sm font-medium text-slate-300">
              Phone number
            </label>
            <input
              id="phone"
              type="tel"
              autoComplete="tel"
              placeholder="+919876543210"
              {...register("phone")}
              className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
            />
            {errors.phone && <p className="mt-1 text-xs text-rose-300">{errors.phone.message}</p>}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-slate-300">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              {...register("password")}
              className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-rose-300">{errors.password.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="confirm_password" className="block text-sm font-medium text-slate-300">
              Confirm password
            </label>
            <input
              id="confirm_password"
              type="password"
              autoComplete="new-password"
              {...register("confirm_password")}
              className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
            />
            {errors.confirm_password && (
              <p className="mt-1 text-xs text-rose-300">{errors.confirm_password.message}</p>
            )}
          </div>
        </div>

        {includeDoctorFields && (
          <div className="space-y-4 rounded-2xl border border-violet-300/20 bg-violet-500/5 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-violet-200">
              Medical &amp; Clinic Details
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="specialization"
                  className="block text-xs font-medium text-slate-300"
                >
                  Medical specialization
                </label>
                <input
                  id="specialization"
                  type="text"
                  placeholder="e.g. Cardiology, General Medicine"
                  {...register("specialization")}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
                />
                {errors.specialization && (
                  <p className="mt-1 text-xs text-rose-300">{errors.specialization.message}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="registration_number"
                  className="block text-xs font-medium text-slate-300"
                >
                  Medical registration number
                </label>
                <input
                  id="registration_number"
                  type="text"
                  placeholder="e.g. KMC-12345"
                  {...register("registration_number")}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
                />
                {errors.registration_number && (
                  <p className="mt-1 text-xs text-rose-300">{errors.registration_number.message}</p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="clinic_name" className="block text-xs font-medium text-slate-300">
                Clinic / chamber name
              </label>
              <input
                id="clinic_name"
                type="text"
                placeholder="e.g. Indiranagar Heart Care"
                {...register("clinic_name")}
                className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
              />
              {errors.clinic_name && (
                <p className="mt-1 text-xs text-rose-300">{errors.clinic_name.message}</p>
              )}
            </div>

            <ClinicLocationPicker
              lat={clinicLat}
              lng={clinicLng}
              label="Find your clinic on OpenStreetMap"
              onLocationChange={handleClinicLocationSelect}
            />

            <div>
              <label htmlFor="clinic_address" className="block text-xs font-medium text-slate-300">
                Clinic address
              </label>
              <input
                id="clinic_address"
                type="text"
                placeholder="e.g. 100 Feet Road, Indiranagar"
                {...register("clinic_address")}
                className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
              />
              {errors.clinic_address && (
                <p className="mt-1 text-xs text-rose-300">{errors.clinic_address.message}</p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="clinic_locality" className="block text-xs font-medium text-slate-300">
                  Locality / Area (optional)
                </label>
                <input
                  id="clinic_locality"
                  type="text"
                  placeholder="e.g. Indiranagar"
                  {...register("clinic_locality")}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="clinic_city" className="block text-xs font-medium text-slate-300">
                  City (optional)
                </label>
                <input
                  id="clinic_city"
                  type="text"
                  placeholder="e.g. Bengaluru"
                  {...register("clinic_city")}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="clinic_state" className="block text-xs font-medium text-slate-300">
                  State (optional)
                </label>
                <input
                  id="clinic_state"
                  type="text"
                  placeholder="e.g. Karnataka"
                  {...register("clinic_state")}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="clinic_postal_code"
                  className="block text-xs font-medium text-slate-300"
                >
                  Pincode (optional)
                </label>
                <input
                  id="clinic_postal_code"
                  type="text"
                  placeholder="e.g. 560038"
                  {...register("clinic_postal_code")}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
                />
              </div>
            </div>

            <div>
              <label htmlFor="clinic_country" className="block text-xs font-medium text-slate-300">
                Country (optional)
              </label>
              <input
                id="clinic_country"
                type="text"
                placeholder="e.g. India"
                {...register("clinic_country")}
                className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-sm text-slate-100"
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting || isNeonSubmitting}
          className="w-full rounded-full bg-cyan-300 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-glow-cyan transition hover:bg-cyan-200 disabled:opacity-50"
        >
          {isSubmitting ? "Creating account..." : submitLabel}
        </button>

        {neonAuthEnabled && onNeonRegister && (
          <button
            type="button"
            onClick={handleSubmit(onNeonSubmit)}
            disabled={isSubmitting || isNeonSubmitting}
            className="w-full rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-white/10 disabled:opacity-50"
          >
            {isNeonSubmitting ? "Creating Neon Auth account..." : "Register with Neon Auth"}
          </button>
        )}
      </form>

      <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
        <Link to="/login" className="hover:text-cyan-300 hover:underline">
          Already have an account? Sign in
        </Link>
        <Link to={alternateLinkTo} className="hover:text-cyan-300 hover:underline">
          {alternateLinkLabel}
        </Link>
      </div>
    </section>
  );
}
