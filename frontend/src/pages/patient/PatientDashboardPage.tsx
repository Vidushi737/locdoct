import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  CircleAlert,
  Clock3,
  Droplets,
  MapPin,
  Phone,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import AnimatedContent from "../../components/AnimatedContent";
import { useAuth } from "../../context/AuthContext";
import { fetchPatientAppointments } from "../../services/appointmentService";
import { fetchMyPatientProfile } from "../../services/patientService";
import type { Appointment, PatientProfile } from "../../types/api";

const FolderFloat = lazy(() => import("../../components/FolderFloat"));

const QUICK_ACTIONS = [
  { label: "Find a doctor", value: "/doctors" },
  { label: "My appointments", value: "/patient/appointments" },
  { label: "Health profile", value: "/patient/profile" },
  { label: "MedFind", value: "/medfind" },
];

const QUICK_ACTIONS_COMPACT = [
  { label: "Doctors", value: "/doctors" },
  { label: "Visits", value: "/patient/appointments" },
  { label: "Profile", value: "/patient/profile" },
  { label: "MedFind", value: "/medfind" },
];

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending",
  CONFIRMED: "Confirmed",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  REJECTED: "Rejected",
  NO_SHOW: "No show",
};

function statusBadgeClass(status: string): string {
  switch (status) {
    case "CONFIRMED":
      return "bg-emerald-50 text-emerald-700 ring-emerald-100";
    case "PENDING":
      return "bg-amber-50 text-amber-700 ring-amber-100";
    default:
      return "bg-slate-100 text-slate-600 ring-slate-200";
  }
}

function greetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatAppointmentDate(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
}

function formatAppointmentTime(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function calculateAge(dateOfBirth: string | null): number | null {
  if (!dateOfBirth) return null;
  const birth = new Date(dateOfBirth);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

function titleCase(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase();
}

function useCompactViewport(): boolean {
  const [compact, setCompact] = useState(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(max-width: 640px)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(max-width: 640px)");
    const sync = () => setCompact(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  return compact;
}

function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const reduceMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduceMotion) {
      setDisplay(value);
      return;
    }

    let frame = 0;
    const start = performance.now();
    const from = display;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 700);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return <>{display}</>;
}

function ProfileRing({ value }: { value: number }) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (circumference * value) / 100;

  return (
    <div className="relative h-20 w-20 shrink-0">
      <svg viewBox="0 0 64 64" className="h-20 w-20 -rotate-90" aria-hidden="true">
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="6"
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="#a7f3d0"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-1000 ease-out"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-extrabold text-white">
        {value}%
      </span>
    </div>
  );
}

function SnapshotFact({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-teal-600 shadow-sm ring-1 ring-slate-100">
        <Icon className="h-4 w-4" />
      </span>
      <p className="mt-2.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
        {label}
      </p>
      <p className="mt-0.5 truncate text-sm font-semibold text-slate-800">{value}</p>
    </div>
  );
}

export function PatientDashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const compact = useCompactViewport();

  const [profile, setProfile] = useState<PatientProfile | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);

    Promise.allSettled([
      fetchMyPatientProfile(),
      fetchPatientAppointments({ limit: 20 }),
    ])
      .then(([profileResult, appointmentsResult]) => {
        if (cancelled) return;
        if (profileResult.status === "fulfilled") {
          setProfile(profileResult.value);
        }
        if (appointmentsResult.status === "fulfilled") {
          setAppointments(appointmentsResult.value.items);
        }
        setLoadError(
          profileResult.status === "rejected" || appointmentsResult.status === "rejected",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const upcomingAppointments = useMemo(() => {
    const now = Date.now();
    return appointments
      .filter(
        (appointment) =>
          (appointment.status === "PENDING" || appointment.status === "CONFIRMED") &&
          new Date(appointment.slot_start).getTime() >= now,
      )
      .sort(
        (a, b) => new Date(a.slot_start).getTime() - new Date(b.slot_start).getTime(),
      );
  }, [appointments]);

  const nextAppointment = upcomingAppointments[0] ?? null;
  const nextSlot = nextAppointment ? new Date(nextAppointment.slot_start) : null;
  const age = calculateAge(profile?.date_of_birth ?? null);

  const completion = useMemo(() => {
    const checks = [
      profile?.full_name,
      profile?.date_of_birth,
      profile?.gender,
      profile?.blood_group,
      profile?.address_line1,
      profile?.city,
      profile?.medical_history_summary,
      profile && profile.emergency_contacts.length > 0 ? "yes" : "",
    ];
    const filled = checks.filter((value) => Boolean(value && String(value).trim())).length;
    return Math.round((filled / checks.length) * 100);
  }, [profile]);

  const displayName =
    profile?.full_name?.trim() || user?.email?.split("@")[0]?.trim() || "there";
  const firstName = displayName.split(/\s+/)[0];
  const greeting = greetingForHour(new Date().getHours());
  const todayLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
      }).format(new Date()),
    [],
  );

  const stats = [
    {
      label: "Upcoming visits",
      value: upcomingAppointments.length,
      icon: CalendarDays,
      accent: "bg-teal-50 text-teal-600 ring-teal-100",
    },
    {
      label: "Total appointments",
      value: appointments.length,
      icon: Clock3,
      accent: "bg-cyan-50 text-cyan-700 ring-cyan-100",
    },
    {
      label: "Allergies on record",
      value: profile?.allergies.length ?? 0,
      icon: ShieldAlert,
      accent: "bg-amber-50 text-amber-600 ring-amber-100",
    },
    {
      label: "Emergency contacts",
      value: profile?.emergency_contacts.length ?? 0,
      icon: Phone,
      accent: "bg-emerald-50 text-emerald-600 ring-emerald-100",
    },
  ];

  const emergencyContact = profile?.emergency_contacts[0] ?? null;
  const quickActions = compact ? QUICK_ACTIONS_COMPACT : QUICK_ACTIONS;

  return (
    <div className="space-y-5 sm:space-y-6">
      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <CircleAlert className="h-4 w-4 shrink-0" />
          <p className="min-w-0 flex-1">
            Some of your health details couldn&apos;t load. Your saved information is safe.
          </p>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className="rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            Try again
          </button>
        </div>
      )}

      <AnimatedContent
        trigger="mount"
        distance={28}
        duration={0.9}
        blur={8}
        className="relative overflow-hidden rounded-3xl border border-cyan-400/20 bg-gradient-to-br from-[#081a24] via-[#0c2633] to-[#0a1426] p-6 text-white shadow-[0_30px_70px_-40px_rgba(34,211,238,0.35)] sm:p-8"
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -right-24 -top-28 h-72 w-72 rounded-full bg-emerald-300/25 blur-3xl" />
          <div className="absolute -bottom-32 left-1/4 h-72 w-72 rounded-full bg-cyan-200/20 blur-3xl" />
          <div className="absolute right-10 top-10 h-40 w-40 rounded-full border border-white/10" />
          <div className="absolute right-16 top-16 h-24 w-24 rounded-full border border-white/10" />
        </div>

        <div className="relative flex flex-col gap-7 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.24em] text-teal-100/80">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-200 opacity-75 motion-reduce:animate-none" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-200" />
              </span>
              {todayLabel}
            </p>

            <h1 className="mt-3 font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              Your health, at a glance
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-teal-50/90">
              {greeting}, {firstName}.{" "}
              {nextAppointment && nextSlot
                ? `Your next visit with ${nextAppointment.doctor_name} is ${formatAppointmentDate(
                    nextSlot,
                  )} at ${formatAppointmentTime(nextSlot)}.`
                : "You have no upcoming visits — find a verified doctor near you whenever you're ready."}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                to="/doctors"
                className="group inline-flex items-center gap-2 rounded-full bg-cyan-300 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-glow-cyan transition hover:bg-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
              >
                <Search className="h-4 w-4" />
                Find a doctor
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                to="/patient/appointments"
                className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur transition hover:border-white/40 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <CalendarDays className="h-4 w-4" />
                My appointments
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
            <ProfileRing value={completion} />
            <div>
              <p className="text-sm font-bold">Profile strength</p>
              <p className="mt-0.5 text-xs text-teal-100/80">
                {completion >= 100 ? "Everything is complete." : `${completion}% complete`}
              </p>
              <Link
                to="/patient/profile"
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-emerald-100 transition hover:text-white"
              >
                {completion >= 100 ? "Review profile" : "Complete profile"}
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </AnimatedContent>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat, index) => (
          <AnimatedContent
            key={stat.label}
            trigger="mount"
            distance={18}
            duration={0.7}
            delay={0.15 + index * 0.08}
            blur={4}
          >
            <div className="group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-md">
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ring-1 transition-transform duration-300 group-hover:scale-105 ${stat.accent}`}
              >
                <stat.icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-2xl font-extrabold leading-none tracking-tight text-slate-900">
                  <AnimatedNumber value={stat.value} />
                </p>
                <p className="mt-1 text-xs font-medium text-slate-500">{stat.label}</p>
              </div>
            </div>
          </AnimatedContent>
        ))}
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-5">
          <AnimatedContent
            trigger="mount"
            distance={22}
            duration={0.75}
            delay={0.35}
            blur={5}
          >
            <section
              aria-labelledby="next-visit-heading"
              className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600 ring-1 ring-teal-100">
                    <CalendarDays className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h2 id="next-visit-heading" className="text-sm font-bold text-slate-900">
                      Next visit
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      {loading
                        ? "Checking your schedule…"
                        : `${upcomingAppointments.length} upcoming ${
                            upcomingAppointments.length === 1 ? "appointment" : "appointments"
                          }`}
                    </p>
                  </div>
                </div>
                <Link
                  to="/patient/appointments"
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-teal-700 transition hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                >
                  View all
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="mt-4">
                {loading ? (
                  <div className="flex items-center gap-4">
                    <div className="h-16 w-16 animate-pulse rounded-2xl bg-slate-100" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-1/2 animate-pulse rounded-full bg-slate-100" />
                      <div className="h-3 w-2/3 animate-pulse rounded-full bg-slate-100" />
                      <div className="h-3 w-1/3 animate-pulse rounded-full bg-slate-100" />
                    </div>
                  </div>
                ) : nextAppointment && nextSlot ? (
                  <div className="flex flex-col gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 sm:flex-row sm:items-center">
                    <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-500 text-white shadow-md shadow-teal-600/20">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-teal-50/90">
                        {new Intl.DateTimeFormat(undefined, { month: "short" }).format(nextSlot)}
                      </span>
                      <span className="text-xl font-extrabold leading-none">
                        {nextSlot.getDate().toString().padStart(2, "0")}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {nextAppointment.doctor_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {nextAppointment.doctor_specialization}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock3 className="h-3.5 w-3.5 text-teal-600" />
                          {formatAppointmentTime(nextSlot)}
                        </span>
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                          <span className="truncate">
                            {nextAppointment.chamber_name}, {nextAppointment.chamber_city}
                          </span>
                        </span>
                      </div>
                    </div>
                    <span
                      className={`inline-flex w-fit items-center rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ring-1 ${statusBadgeClass(
                        nextAppointment.status,
                      )}`}
                    >
                      {STATUS_LABEL[nextAppointment.status] ?? nextAppointment.status}
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-5 py-8 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-teal-600 shadow-sm ring-1 ring-slate-100">
                      <Stethoscope className="h-5 w-5" />
                    </span>
                    <p className="mt-3 text-sm font-bold text-slate-900">No upcoming visits</p>
                    <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                      Find a verified local doctor, check live chamber availability, and book a real
                      slot.
                    </p>
                    <Link
                      to="/doctors"
                      className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-teal-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2"
                    >
                      <Search className="h-3.5 w-3.5" />
                      Find a doctor
                    </Link>
                  </div>
                )}
              </div>
            </section>
          </AnimatedContent>

          <AnimatedContent
            trigger="mount"
            distance={22}
            duration={0.75}
            delay={0.45}
            blur={5}
          >
            <section
              aria-labelledby="health-snapshot-heading"
              className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
                    <Sparkles className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h2
                      id="health-snapshot-heading"
                      className="text-sm font-bold text-slate-900"
                    >
                      Health snapshot
                    </h2>
                    <p className="text-[11px] text-slate-500">What your doctor should know</p>
                  </div>
                </div>
                <Link
                  to="/patient/profile"
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-teal-700 transition hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                >
                  Manage
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <SnapshotFact
                  icon={Droplets}
                  label="Blood group"
                  value={profile?.blood_group || (loading ? "…" : "Not set")}
                />
                <SnapshotFact
                  icon={UserRound}
                  label="Age"
                  value={age !== null ? `${age} years` : loading ? "…" : "Not set"}
                />
                <SnapshotFact
                  icon={MapPin}
                  label="City"
                  value={profile?.city || (loading ? "…" : "Not set")}
                />
              </div>

              <div className="mt-5 space-y-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                    Allergies
                  </p>
                  {profile && profile.allergies.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {profile.allergies.map((allergy) => (
                        <span
                          key={allergy.id}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${
                            allergy.severity === "SEVERE"
                              ? "bg-rose-50 text-rose-700 ring-rose-100"
                              : allergy.severity === "MODERATE"
                                ? "bg-amber-50 text-amber-700 ring-amber-100"
                                : "bg-slate-50 text-slate-600 ring-slate-200"
                          }`}
                        >
                          <ShieldAlert className="h-3 w-3" />
                          {allergy.allergen}
                          {allergy.severity ? ` · ${titleCase(allergy.severity)}` : ""}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1.5 text-sm text-slate-500">
                      {loading ? "Loading your health record…" : "No allergies recorded."}
                    </p>
                  )}
                </div>

                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                    Medical history
                  </p>
                  <p
                    className={`mt-1.5 text-sm leading-relaxed ${
                      profile?.medical_history_summary ? "text-slate-600" : "text-slate-500"
                    }`}
                  >
                    {profile?.medical_history_summary ||
                      (loading
                        ? "Loading your health record…"
                        : "Add a short medical history so doctors can prepare before your visit.")}
                  </p>
                </div>
              </div>
            </section>
          </AnimatedContent>
        </div>

        <div className="space-y-5">
          <AnimatedContent
            trigger="mount"
            distance={22}
            duration={0.75}
            delay={0.4}
            blur={5}
          >
            <section
              aria-labelledby="quick-actions-heading"
              className="relative z-10 rounded-3xl border border-slate-200 bg-gradient-to-b from-white to-teal-50/40 p-5 shadow-sm sm:p-6"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600 ring-1 ring-teal-100">
                  <Sparkles className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h2 id="quick-actions-heading" className="text-sm font-bold text-slate-900">
                    Quick actions
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Open the folder and pick a shortcut
                  </p>
                </div>
              </div>

              <div className="flex min-h-[250px] items-end justify-center pt-16">
                <Suspense
                  fallback={
                    <div
                      className="h-[150px] w-[190px] animate-pulse rounded-2xl bg-slate-100"
                      aria-hidden="true"
                    />
                  }
                >
                  <FolderFloat
                    items={quickActions}
                    label="Care folder"
                    sublabel={`${quickActions.length} shortcuts`}
                    trigger="click"
                    physics={!compact}
                    drift={0.45}
                    width={compact ? 180 : 204}
                    height={compact ? 132 : 150}
                    spread={compact ? 128 : 172}
                    lift={compact ? 24 : 30}
                    folderColor="#115e59"
                    frontColor="#0f766e"
                    paperColor="#ecfdf5"
                    itemColor="#ffffff"
                    itemTextColor="#134e4a"
                    labelColor="#ecfdf5"
                    onSelect={(value) => navigate(value)}
                  />
                </Suspense>
              </div>
            </section>
          </AnimatedContent>

          <AnimatedContent
            trigger="mount"
            distance={22}
            duration={0.75}
            delay={0.5}
            blur={5}
          >
            <section
              aria-labelledby="emergency-heading"
              className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
                    <ShieldCheck className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h2 id="emergency-heading" className="text-sm font-bold text-slate-900">
                      Emergency contact
                    </h2>
                    <p className="text-[11px] text-slate-500">Someone we can reach fast</p>
                  </div>
                </div>
                <Link
                  to="/patient/profile"
                  className="rounded-full px-2.5 py-1 text-xs font-semibold text-teal-700 transition hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                >
                  Edit
                </Link>
              </div>

              {emergencyContact ? (
                <div className="mt-4 flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-emerald-500 text-sm font-extrabold text-white shadow-sm">
                    {emergencyContact.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {emergencyContact.name}
                    </p>
                    <p className="text-xs text-slate-500">{emergencyContact.relationship}</p>
                  </div>
                  <a
                    href={`tel:${emergencyContact.phone}`}
                    aria-label={`Call ${emergencyContact.name}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-teal-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-teal-50 hover:text-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                  >
                    <Phone className="h-4 w-4" />
                  </a>
                </div>
              ) : (
                <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-4">
                  <p className="text-sm font-semibold text-slate-800">No contact added yet</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    Add a trusted person so clinics can reach someone if needed.
                  </p>
                  <Link
                    to="/patient/profile"
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-700 focus-visible:ring-offset-2"
                  >
                    Add emergency contact
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </section>
          </AnimatedContent>
        </div>
      </div>
    </div>
  );
}
