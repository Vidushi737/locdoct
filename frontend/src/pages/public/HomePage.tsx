import {
  Activity,
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  CircleCheck,
  HeartPulse,
  LayoutDashboard,
  MapPin,
  Pill,
  Search,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { APP_CONFIG } from "../../app/config";
import { DoctorPulseAnimation } from "../../components/DoctorPulseAnimation";
import Particles from "../../components/Particles";
import { useAuth } from "../../context/AuthContext";

interface TrustPoint {
  icon: LucideIcon;
  title: string;
  detail: string;
}

interface QuickAction {
  title: string;
  description: string;
  to: string;
  icon: LucideIcon;
  tone: string;
  cta: string;
  badge?: string;
}

const trustPoints: TrustPoint[] = [
  { icon: BadgeCheck, title: "Verified doctors", detail: "Council-checked profiles" },
  { icon: CalendarDays, title: "Live availability", detail: "Real chamber slots" },
  { icon: ShieldCheck, title: "Secure by design", detail: "Backend-enforced access" },
];

const steps = [
  {
    title: "Find your doctor",
    description: "Search verified profiles by specialty, fee, and distance.",
  },
  {
    title: "Pick a live slot",
    description: "See real chamber availability — never synthetic stock.",
  },
  {
    title: "Get a real confirmation",
    description: "The doctor confirms or declines. No fake bookings.",
  },
];

export function HomePage() {
  const { user, isAuthenticated } = useAuth();
  const dashboardPath = user?.role === "DOCTOR" ? "/doctor/dashboard" : "/patient/dashboard";

  const quickActions: QuickAction[] = [
    {
      title: "Find a doctor",
      description: "Search verified local doctors by specialty, fee, and distance.",
      to: "/doctors",
      icon: Search,
      tone: "bg-teal-50 text-teal-700 ring-teal-100",
      cta: "Start searching",
    },
    {
      title: "Check live status",
      description: "See backend, database, and Redis health in real time.",
      to: "/status",
      icon: Activity,
      tone: "bg-sky-50 text-sky-700 ring-sky-100",
      cta: "View status",
    },
    {
      title: "MedFind",
      description: "Honest medicine discovery. Arriving in Phase 8.",
      to: "/medfind",
      icon: Pill,
      tone: "bg-amber-50 text-amber-700 ring-amber-100",
      cta: "Preview",
      badge: "Soon",
    },
    {
      title: isAuthenticated ? "Go to dashboard" : "Create an account",
      description: isAuthenticated
        ? "Pick up where you left off and manage your care."
        : "Register as a patient or a doctor in a few minutes.",
      to: isAuthenticated ? dashboardPath : "/register/patient",
      icon: isAuthenticated ? LayoutDashboard : UserPlus,
      tone: "bg-indigo-50 text-indigo-700 ring-indigo-100",
      cta: isAuthenticated ? "Open workspace" : "Get started",
    },
  ];

  return (
    <div className="space-y-8">
      {/* Page intro */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xs font-bold uppercase tracking-[0.25em] text-teal-700">
            {APP_CONFIG.appName}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            A calmer way to find care and run your practice.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Honest by design
          </span>
          <span className="hidden sm:inline">·</span>
          <span className="hidden sm:inline">
            {new Date().toLocaleDateString(undefined, {
              weekday: "long",
              month: "short",
              day: "numeric",
            })}
          </span>
        </div>
      </div>

      {/* Hero */}
      <section className="relative min-h-[540px] overflow-hidden rounded-[2rem] border border-slate-800/80 bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 text-white shadow-xl">
        <div className="pointer-events-none absolute inset-0" data-testid="hero-particles">
          <Particles
            particleColors={["#ffffff", "#5eead4", "#2dd4bf"]}
            particleCount={200}
            particleSpread={10}
            speed={0.1}
            particleBaseSize={100}
            glow={0.5}
            twinkle={0.3}
            moveParticlesOnHover
            hoverEffect="parallax"
          />
        </div>
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-teal-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-emerald-500/15 blur-3xl" />

        <div className="relative z-10 grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:p-10">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-400/30 bg-white/10 px-3 py-1 text-xs font-semibold text-teal-200 backdrop-blur-md">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-300 opacity-75 motion-reduce:animate-none" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-teal-400" />
              </span>
              Built for local care
            </div>

            <h2 className="mt-5 text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]">
              Your health, in <span className="text-teal-300">good hands.</span>
            </h2>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300">
              Find verified doctors near you, see live chamber availability, and book real
              appointments — without phone tag or fake confirmations.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                to="/doctors"
                className="group inline-flex items-center gap-2 rounded-xl bg-teal-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-sm shadow-teal-500/20 transition hover:bg-teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
              >
                Find local doctors
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                to={isAuthenticated ? dashboardPath : "/register/patient"}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white backdrop-blur-sm transition hover:border-white/30 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
              >
                {isAuthenticated ? "Open my dashboard" : "Create an account"}
              </Link>
            </div>

            <dl className="mt-8 grid max-w-lg grid-cols-1 gap-3 border-t border-white/15 pt-6 sm:grid-cols-3">
              {trustPoints.map(({ icon: Icon, title, detail }) => (
                <div key={title} className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-teal-300 ring-1 ring-white/15 backdrop-blur-sm">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <dt className="text-xs font-semibold text-white">{title}</dt>
                    <dd className="mt-0.5 text-xs text-slate-300">{detail}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </div>

          <div className="relative rounded-3xl border border-white/10 bg-white/[0.04] p-3 backdrop-blur-sm">
            <DoctorPulseAnimation />
          </div>
        </div>
      </section>

      {/* Quick actions */}
      <section>
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Quick actions</h2>
            <p className="mt-1 text-sm text-slate-500">Everything you need, one tap away.</p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {quickActions.map(({ title, description, to, icon: Icon, tone, cta, badge }) => (
            <Link
              key={title}
              to={to}
              className="group relative flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2"
            >
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl ring-1 ${tone}`}>
                <Icon className="h-5 w-5" />
              </div>
              {badge && (
                <span className="absolute right-4 top-4 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 ring-1 ring-amber-100">
                  {badge}
                </span>
              )}
              <h3 className="mt-4 text-sm font-semibold text-slate-900">{title}</h3>
              <p className="mt-1 flex-1 text-sm leading-relaxed text-slate-500">{description}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-teal-700">
                {cta}
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Two-sided value + how it works */}
      <section className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <h2 className="text-lg font-semibold text-slate-900">Built for both sides of the visit</h2>
          <p className="mt-1 text-sm text-slate-500">
            One honest workflow for patients and independent doctors.
          </p>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-teal-50/70 p-5 ring-1 ring-teal-100">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-teal-700 ring-1 ring-teal-100">
                <HeartPulse className="h-5 w-5" />
              </span>
              <h3 className="mt-3 text-sm font-semibold text-slate-900">For patients</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                {[
                  "Find verified doctors by specialty and location",
                  "Book live chamber slots in a few taps",
                  "Manage appointments and your health profile",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <Link
                to="/doctors"
                className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                Find a doctor
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="rounded-xl bg-indigo-50/70 p-5 ring-1 ring-indigo-100">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-indigo-700 ring-1 ring-indigo-100">
                <Stethoscope className="h-5 w-5" />
              </span>
              <h3 className="mt-3 text-sm font-semibold text-slate-900">For doctors</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                {[
                  "Publish chambers, schedules, and breaks",
                  "Receive and manage real appointment requests",
                  "Keep verification and your public profile current",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <Link
                to={user?.role === "DOCTOR" ? "/doctor/dashboard" : "/register/doctor"}
                className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-800"
              >
                {user?.role === "DOCTOR" ? "Open doctor dashboard" : "Create a doctor account"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">How it works</h2>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600 ring-1 ring-teal-100">
              <Sparkles className="h-4 w-4" />
            </span>
          </div>
          <ol className="mt-5 space-y-4">
            {steps.map((step, index) => (
              <li key={step.title} className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-600 text-xs font-bold text-white">
                  {index + 1}
                </span>
                <div>
                  <p className="text-sm font-semibold text-slate-900">{step.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                    {step.description}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <Link
            to="/status"
            className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            <Activity className="h-3.5 w-3.5" />
            View system status
          </Link>
        </div>
      </section>

      {/* Doctor CTA */}
      <section className="relative overflow-hidden rounded-2xl bg-slate-900 p-6 text-white sm:p-8">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-teal-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-300">
              For doctors
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight">
              Run your practice, not a phone queue.
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Publish your chambers and schedules, receive real appointment requests, and keep
              your availability honest — all from one workspace.
            </p>
            <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-teal-300" />
                Local chambers
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5 text-teal-300" />
                Real schedules
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-teal-300" />
                Verified practice
              </span>
            </div>
          </div>
          <Link
            to={user?.role === "DOCTOR" ? "/doctor/dashboard" : "/register/doctor"}
            className="group inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-500 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
          >
            {user?.role === "DOCTOR" ? "Open doctor dashboard" : "Create a doctor account"}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="flex flex-col gap-2 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
        <p>
          © {new Date().getFullYear()} {APP_CONFIG.appName}. Built for independent local doctors
          and their patients.
        </p>
        <p className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
          No fake confirmations. No synthetic availability.
        </p>
      </footer>
    </div>
  );
}
