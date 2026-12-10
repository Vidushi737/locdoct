import { useState } from "react";
import {
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  ChevronDown,
  ClipboardList,
  HeartPulse,
  LayoutDashboard,
  MapPin,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { Link, Navigate } from "react-router-dom";
import { APP_CONFIG } from "../../app/config";
import AnimatedContent from "../../components/AnimatedContent";
import { DoctorLogo } from "../../components/DoctorLogo";
import { DoctorMascot } from "../../components/DoctorMascot";
import { DoctorPulseAnimation } from "../../components/DoctorPulseAnimation";
import {
  HeadingDropletAccent,
  LiquidDropBackdrop,
  SectionDropletDivider,
} from "../../components/LiquidDrops";
import ParticleText from "../../components/ParticleText";
import Particles from "../../components/Particles";
import { PulseRate } from "../../components/PulseRate";
import {
  HandwrittenNote,
  ScribbleArrow,
  ScribbleCircle,
  ScribbleUnderline,
} from "../../components/ScribbleDecoration";
import { useAuth } from "../../context/AuthContext";

const PATIENT_STEPS = [
  { title: "Create an account", desc: "Choose Patient and set up your personal care profile in seconds." },
  { title: "Discover a doctor", desc: "Search verified independent clinicians by city, pincode, area, or specialty." },
  { title: "Choose an available slot", desc: "See real chamber timings generated directly from the doctor's schedule." },
  { title: "Book an appointment", desc: "Reserve your slot cleanly with instant status tracking and zero fake confirms." },
  { title: "Visit the doctor", desc: "Receive digital prescriptions, access notes, and manage follow-up care." },
];

const DOCTOR_STEPS = [
  { title: "Register as a doctor", desc: "Select Doctor and enter your medical credentials & primary clinic." },
  { title: "Complete practice details", desc: "Add qualifications, verification documents, and independent chambers." },
  { title: "Set availability", desc: "Define weekly rules, break windows, leave days, and slot durations." },
  { title: "Receive bookings", desc: "Accept or manage real patient requests with built-in conflict prevention." },
  { title: "Manage your practice", desc: "Consult patients, issue versioned prescriptions, and track care history." },
];

const FEATURES = [
  {
    icon: CalendarCheck,
    title: "Easy appointment booking",
    desc: "Patients view genuine clinic slots in local chamber time and book without phone tag.",
    tint: "from-cyan-300/20 to-teal-400/10 text-cyan-300 border-cyan-300/25",
  },
  {
    icon: UserCheck,
    title: "Digital doctor profiles",
    desc: "Showcase qualifications, verification status, clinic addresses, and consultation fees clearly.",
    tint: "from-violet-300/20 to-indigo-400/10 text-violet-300 border-violet-300/25",
  },
  {
    icon: ClipboardList,
    title: "Smart appointment management",
    desc: "Confirm, reschedule, complete, or cancel visits with auditable status transitions.",
    tint: "from-amber-300/20 to-rose-400/10 text-amber-200 border-amber-300/25",
  },
  {
    icon: CalendarClock,
    title: "Doctor availability management",
    desc: "Weekly schedules, mid-day breaks, leave overrides, and database-enforced double-booking locks.",
    tint: "from-emerald-300/20 to-teal-400/10 text-emerald-300 border-emerald-300/25",
  },
  {
    icon: Users,
    title: "Patient management",
    desc: "Relationship-scoped patient summaries, allergies, consultation notes, and shared records.",
    tint: "from-sky-300/20 to-cyan-400/10 text-sky-300 border-sky-300/25",
  },
  {
    icon: LayoutDashboard,
    title: "Dedicated two-role dashboards",
    desc: "Completely tailored workspaces for patients booking care and doctors running chambers.",
    tint: "from-rose-300/20 to-amber-300/10 text-rose-200 border-rose-300/25",
  },
];

export function HomePage() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [journeyTab, setJourneyTab] = useState<"patient" | "doctor">("patient");

  if (isLoading) {
    return (
      <div className="flex min-h-[100svh] items-center justify-center bg-[#05070d]">
        <div className="flex flex-col items-center gap-4">
          <span className="h-10 w-10 animate-spin rounded-full border-2 border-teal-300/20 border-t-teal-300" />
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-slate-500">
            Restoring session
          </p>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return (
      <Navigate
        to={user?.role === "DOCTOR" ? "/doctor/dashboard" : "/patient/dashboard"}
        replace
      />
    );
  }

  const activeSteps = journeyTab === "patient" ? PATIENT_STEPS : DOCTOR_STEPS;

  return (
    <div className="relative w-full bg-[#05070d] text-slate-100">
      {/* Section 1 — Preserved Interactive Hero */}
      <section className="relative flex min-h-[100svh] w-full flex-col items-center justify-center overflow-hidden bg-[#05070d] px-5 py-16 text-slate-100 sm:px-8">
        {/* Backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-grid-dark opacity-70 [mask-image:radial-gradient(ellipse_at_center,black_15%,transparent_78%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[42rem] w-[42rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-500/10 blur-[130px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 top-1/4 h-80 w-80 rounded-full bg-cyan-400/15 blur-[110px] animate-aurora motion-reduce:animate-none"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 bottom-1/4 h-80 w-80 rounded-full bg-violet-500/15 blur-[110px] animate-aurora motion-reduce:animate-none"
          style={{ animationDelay: "-7s" }}
        />

        <LiquidDropBackdrop subtle />

        <div
          data-testid="hero-particles"
          className="pointer-events-none absolute inset-0 opacity-70"
        >
          <Particles
            particleColors={["#5eead4", "#22d3ee", "#a78bfa"]}
            particleCount={140}
            particleSpread={12}
            speed={0.08}
            particleBaseSize={85}
            glow={0.35}
            twinkle={0.25}
            moveParticlesOnHover
            hoverEffect="parallax"
            alphaParticles
            opacity={0.7}
          />
        </div>

        <div className="relative z-10 mb-6 flex w-full max-w-6xl items-center justify-between gap-4">
          <Link
            to="/"
            className="glass-dark inline-flex items-center gap-3 rounded-2xl border border-white/15 px-3.5 py-2 transition hover:border-cyan-400/40"
          >
            <DoctorLogo size="md" />
            <div>
              <span className="block font-display text-sm font-extrabold tracking-tight text-white sm:text-base">
                {APP_CONFIG.appName}
              </span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-200/80">
                Local care, honestly
              </span>
            </div>
          </Link>

          <div className="hidden items-center gap-2 sm:flex">
            <Link
              to="/doctors"
              className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
            >
              Find Doctors
            </Link>
            <Link
              to="/login"
              className="rounded-full border border-cyan-300/35 bg-cyan-400/15 px-4 py-2 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-400/25"
            >
              Sign in
            </Link>
          </div>
        </div>

        <div className="relative z-10 flex w-full max-w-6xl flex-col items-center">
          <div className="mb-3 flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1 backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 text-amber-200" />
            <span className="font-hand text-lg tracking-wide text-amber-100">
              independent doctors &amp; local chambers, connected cleanly
            </span>
          </div>

          <div className="relative flex w-full items-center justify-center">
            <PulseRate />

            <h1 className="relative z-10 h-[124px] w-full max-w-[calc(100%-4.5rem)] animate-fade-in pr-4 font-display sm:h-[172px] sm:max-w-3xl sm:pr-0 lg:h-[200px] xl:max-w-5xl">
              <ParticleText
                text={APP_CONFIG.appName}
                particleSize={2.3}
                density={3}
                color="#e8fffb"
                highlightColor="#22d3ee"
                highlightMode="motion"
                shape="circle"
                intro="gather"
                scatter={170}
                gatherDuration={1500}
                stagger={380}
                clickBurst
                burstStrength={0.9}
                pointerRepel={36}
                repelRadius={115}
                idleDrift={0.5}
                trigger="hover"
                fontSize="clamp(4rem, 20vw, 9rem)"
                fontWeight={800}
                fontFamily="inherit"
                glow
                style={{ height: "100%", minHeight: 0 }}
              />
            </h1>

            <DoctorMascot className="absolute right-0 top-1/2 z-20 w-14 -translate-y-1/2 sm:right-2 sm:w-24 lg:w-32 xl:right-8" />
          </div>

          <p className="mt-2 max-w-2xl text-center text-sm leading-relaxed text-slate-300 sm:text-base">
            The digital practice &amp; appointment platform built specifically for independent local
            doctors running their own clinics — and patients seeking honest local care.
          </p>

          <AnimatedContent
            trigger="mount"
            distance={24}
            duration={0.8}
            delay={0.4}
            stagger={0.1}
            blur={6}
            className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:mt-10 sm:w-auto sm:flex-row sm:flex-wrap"
          >
            <Link
              to="/register"
              className="group inline-flex w-full items-center justify-center gap-2 rounded-full bg-cyan-300 px-7 py-3.5 text-sm font-semibold text-slate-950 shadow-glow-cyan transition hover:bg-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#05070d] sm:w-auto"
            >
              <UserPlus className="h-4 w-4" />
              Create account
            </Link>
            <Link
              to="/doctors"
              className="group inline-flex w-full items-center justify-center gap-2 rounded-full border border-teal-300/35 bg-teal-400/10 px-7 py-3.5 text-sm font-semibold text-teal-100 backdrop-blur transition hover:border-teal-300/60 hover:bg-teal-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#05070d] sm:w-auto"
            >
              Find a Doctor
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link
              to="/register/doctor"
              className="group inline-flex w-full items-center justify-center gap-2 rounded-full border border-violet-300/35 bg-violet-400/10 px-7 py-3.5 text-sm font-semibold text-violet-100 backdrop-blur transition hover:border-violet-300/60 hover:bg-violet-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 sm:w-auto"
            >
              <Stethoscope className="h-4 w-4" />
              Join as a Doctor
            </Link>
            <a
              href="#what-is-locdoct"
              className="group inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur transition hover:border-white/25 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 sm:w-auto"
            >
              Know more
              <ChevronDown className="h-4 w-4 transition-transform group-hover:translate-y-0.5" />
            </a>
          </AnimatedContent>

          <div className="mt-6 hidden items-center gap-2 text-xs text-slate-400 sm:flex">
            <ScribbleArrow className="opacity-80" color="#fbbf24" />
            <HandwrittenNote text="scroll down to explore how independent practice works" />
          </div>
        </div>
      </section>

      {/* Section 2 — What is LocDoct? */}
      <section id="what-is-locdoct" className="relative overflow-hidden bg-grain py-20 px-5 sm:px-8">
        <LiquidDropBackdrop subtle />
        <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          <AnimatedContent distance={32} duration={0.8} blur={4} className="space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-300/25 bg-cyan-400/10 px-3.5 py-1 text-xs font-semibold text-cyan-200">
              <HeadingDropletAccent />
              What is LOCDOCT?
            </div>
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Built for{" "}
              <ScribbleUnderline color="#22d3ee">independent doctors</ScribbleUnderline> and the
              patients who trust them.
            </h2>
            <p className="text-base leading-relaxed text-slate-300">
              LOCDOCT is a digital practice management and appointment platform crafted specifically
              for doctors running their own neighbourhood clinics and private chambers — without
              needing hospital software or corporate middlemen.
            </p>
            <p className="text-sm leading-relaxed text-slate-400">
              Doctors organize appointments, clinic timings, consultations, and patient summaries in
              one calm workspace, while patients discover nearby verified practitioners, inspect real
              availability slots, book visits, and keep prescriptions &amp; medical records tidy.
            </p>

            <div className="grid gap-3 pt-2 sm:grid-cols-2">
              <div className="glass-dark rounded-2xl p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-teal-300">
                  Zero fake slots
                </p>
                <p className="mt-1 text-xs text-slate-300">
                  Slots are computed directly from published chamber schedules and protected by
                  database-level exclusion locks.
                </p>
              </div>
              <div className="glass-dark rounded-2xl p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-amber-200">
                  Direct clinic connection
                </p>
                <p className="mt-1 text-xs text-slate-300">
                  Strictly two roles — Patient &amp; Doctor — with relationship-scoped clinical
                  privacy enforced on every request.
                </p>
              </div>
            </div>
          </AnimatedContent>

          <AnimatedContent distance={32} delay={0.15} duration={0.85} blur={4}>
            <div className="glass-dark relative overflow-hidden rounded-3xl border border-white/10 p-5 sm:p-7">
              <div className="mb-3 flex items-center justify-between text-xs text-slate-300">
                <span className="font-hand text-lg text-amber-200">
                  live patient-doctor link
                </span>
                <span className="rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  Verified chambers
                </span>
              </div>
              <div className="overflow-hidden rounded-2xl bg-[#07111a]/90 p-3">
                <DoctorPulseAnimation />
              </div>
            </div>
          </AnimatedContent>
        </div>
      </section>

      <SectionDropletDivider />

      {/* Section 3 — Two Sides of LocDoct */}
      <section className="relative py-16 px-5 sm:px-8">
        <div className="mx-auto max-w-6xl space-y-10">
          <AnimatedContent distance={24} className="text-center">
            <p className="font-hand text-2xl text-amber-200">two experiences, one care loop</p>
            <h2 className="mt-1 font-display text-3xl font-extrabold text-white sm:text-4xl">
              Two sides of <ScribbleCircle color="#5eead4">LOCDOCT</ScribbleCircle>
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-300">
              Sign in as a Patient or Doctor and get a dedicated portal tailored to your side of care.
            </p>
          </AnimatedContent>

          <AnimatedContent stagger={0.14} distance={28} className="grid gap-6 lg:grid-cols-2">
            {/* Patient Experience Card */}
            <div className="group relative overflow-hidden rounded-3xl border border-cyan-300/20 bg-gradient-to-br from-[#091b24]/90 via-[#0a1324]/90 to-[#060913]/95 p-7 transition duration-300 hover:-translate-y-1 hover:border-cyan-300/45 hover:shadow-glow-cyan">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-300/15 text-cyan-300 ring-1 ring-cyan-300/30 transition-transform group-hover:scale-105">
                  <HeartPulse className="h-6 w-6" />
                </span>
                <span className="font-hand text-xl text-cyan-200">for patients</span>
              </div>
              <h3 className="mt-5 font-display text-2xl font-bold text-white">
                Patient Experience
              </h3>
              <p className="mt-2 text-sm text-slate-300">
                Clear discovery, honest availability, and calm visit tracking.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-slate-200">
                {[
                  "Discover verified local doctors by city, pincode, area, or specialty",
                  "View rich doctor profiles, clinic chambers, and live availability",
                  "Book real appointments without phone tag",
                  "Track upcoming visits and manage personal appointment history",
                  "Access issued digital prescriptions & private medical records",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-cyan-300" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-6">
                <Link
                  to="/register/patient"
                  className="inline-flex items-center gap-2 rounded-full bg-cyan-300 px-5 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-cyan-200"
                >
                  Start as Patient
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {/* Doctor Experience Card */}
            <div className="group relative overflow-hidden rounded-3xl border border-violet-300/20 bg-gradient-to-br from-[#17112b]/90 via-[#0e1225]/90 to-[#060913]/95 p-7 transition duration-300 hover:-translate-y-1 hover:border-violet-300/45 hover:shadow-[0_18px_50px_-20px_rgba(167,139,250,0.45)]">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-400/15 text-violet-300 ring-1 ring-violet-300/30 transition-transform group-hover:scale-105">
                  <Stethoscope className="h-6 w-6" />
                </span>
                <span className="font-hand text-xl text-amber-200">for independent clinics</span>
              </div>
              <h3 className="mt-5 font-display text-2xl font-bold text-white">
                Doctor Experience
              </h3>
              <p className="mt-2 text-sm text-slate-300">
                Run your chambers digitally without hospital software lock-in.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-slate-200">
                {[
                  "Create a verified digital professional profile with qualifications",
                  "Manage multiple independent clinics/chambers and consultation fees",
                  "Set weekly schedules, breaks, leave dates, and consultation slots",
                  "Accept, reject, complete, or reschedule appointments cleanly",
                  "Access relationship-scoped patient info, consultations & prescriptions",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-violet-300" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-6">
                <Link
                  to="/register/doctor"
                  className="inline-flex items-center gap-2 rounded-full bg-violet-300 px-5 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-violet-200"
                >
                  Start as Doctor
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </AnimatedContent>
        </div>
      </section>

      <SectionDropletDivider />

      {/* Section 4 — How It Works */}
      <section className="relative py-16 px-5 sm:px-8">
        <div className="mx-auto max-w-6xl space-y-8">
          <AnimatedContent distance={24} className="flex flex-col items-center text-center">
            <span className="font-hand text-2xl text-teal-200">step-by-step workflow</span>
            <h2 className="mt-1 font-display text-3xl font-extrabold text-white sm:text-4xl">
              How <ScribbleUnderline color="#fbbf24">It Works</ScribbleUnderline>
            </h2>

            <div className="mt-6 inline-flex rounded-full border border-white/15 bg-white/5 p-1 backdrop-blur">
              <button
                type="button"
                onClick={() => setJourneyTab("patient")}
                className={`rounded-full px-5 py-2 text-xs font-bold transition ${
                  journeyTab === "patient"
                    ? "bg-cyan-300 text-slate-950 shadow-sm"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                For Patients
              </button>
              <button
                type="button"
                onClick={() => setJourneyTab("doctor")}
                className={`rounded-full px-5 py-2 text-xs font-bold transition ${
                  journeyTab === "doctor"
                    ? "bg-violet-300 text-slate-950 shadow-sm"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                For Doctors
              </button>
            </div>
          </AnimatedContent>

          <div className="relative">
            {/* Animated horizontal connecting line on desktop */}
            <svg
              aria-hidden="true"
              viewBox="0 0 1000 40"
              preserveAspectRatio="none"
              className="pointer-events-none absolute left-0 right-0 top-9 hidden h-8 w-full lg:block"
            >
              <path
                d="M 60 20 Q 250 4, 500 20 T 940 20"
                fill="none"
                stroke={journeyTab === "patient" ? "#22d3ee" : "#a78bfa"}
                strokeOpacity="0.45"
                strokeWidth="2.5"
                strokeDasharray="8 8"
              />
            </svg>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {activeSteps.map((step, idx) => (
                <div
                  key={`${journeyTab}-${step.title}`}
                  className="glass-dark relative rounded-2xl p-5 transition duration-300 hover:-translate-y-1 hover:border-cyan-300/35"
                >
                  <span
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold ${
                      journeyTab === "patient"
                        ? "bg-cyan-300 text-slate-950"
                        : "bg-violet-300 text-slate-950"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <h3 className="mt-3 text-sm font-bold text-white">{step.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 5 — Features */}
      <section id="features" className="relative py-16 px-5 sm:px-8">
        <div className="mx-auto max-w-6xl space-y-10">
          <AnimatedContent distance={24} className="text-center">
            <span className="font-hand text-2xl text-amber-200">crafted with care</span>
            <h2 className="mt-1 font-display text-3xl font-extrabold text-white sm:text-4xl">
              Everything an independent clinic needs
            </h2>
          </AnimatedContent>

          <AnimatedContent
            stagger={0.08}
            distance={24}
            className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
          >
            {FEATURES.map((feat) => (
              <div
                key={feat.title}
                className="glass-dark group rounded-3xl p-6 transition duration-300 hover:-translate-y-1 hover:border-white/25"
              >
                <span
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl border bg-gradient-to-br transition-transform group-hover:scale-110 ${feat.tint}`}
                >
                  <feat.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-base font-bold text-white">{feat.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">{feat.desc}</p>
              </div>
            ))}
          </AnimatedContent>
        </div>
      </section>

      <SectionDropletDivider />

      {/* Section 6 — Why LocDoct? */}
      <section id="why-locdoct" className="relative py-16 px-5 sm:px-8">
        <div className="mx-auto max-w-5xl">
          <AnimatedContent distance={26}>
            <div className="glass-dark relative overflow-hidden rounded-3xl border border-amber-200/20 p-7 sm:p-10">
              <LiquidDropBackdrop subtle />
              <div className="relative z-10 space-y-4">
                <span className="font-hand text-2xl text-amber-200">why we built this</span>
                <h2 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
                  Why <ScribbleUnderline color="#fbbf24">LOCDOCT</ScribbleUnderline>?
                </h2>
                <p className="text-sm leading-relaxed text-slate-200 sm:text-base">
                  Many independent doctors still manage daily appointments, chamber timings, and
                  patient notes with paper registers or scattered chat messages. Meanwhile, patients
                  struggle to tell which clinics actually have open slots.
                </p>
                <p className="text-sm leading-relaxed text-slate-300">
                  LOCDOCT organizes an independent doctor&apos;s entire practice digitally —
                  chambers, schedules, bookings, consultations, prescriptions, and patient access —
                  without forcing clinics to belong to a hospital network.
                </p>
              </div>
            </div>
          </AnimatedContent>
        </div>
      </section>

      {/* Section 7 — Final CTA */}
      <section className="relative overflow-hidden py-20 px-5 text-center sm:px-8">
        <LiquidDropBackdrop />
        <AnimatedContent distance={28} className="relative z-10 mx-auto max-w-3xl space-y-6">
          <p className="font-hand text-2xl text-cyan-200">ready when you are</p>
          <h2 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Honest local care starts{" "}
            <ScribbleUnderline color="#5eead4">right here</ScribbleUnderline>.
          </h2>
          <p className="mx-auto max-w-xl text-sm text-slate-300">
            Book verified neighbourhood practitioners or launch your digital clinic workspace in
            minutes.
          </p>
          <div className="flex flex-col items-center justify-center gap-3 pt-2 sm:flex-row">
            <Link
              to="/doctors"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-cyan-300 px-8 py-3.5 text-sm font-bold text-slate-950 shadow-glow-cyan transition hover:bg-cyan-200 sm:w-auto"
            >
              <MapPin className="h-4 w-4" />
              Find Your Doctor
            </Link>
            <Link
              to="/register/doctor"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-violet-300/35 bg-violet-400/15 px-8 py-3.5 text-sm font-bold text-violet-100 transition hover:bg-violet-400/25 sm:w-auto"
            >
              <Stethoscope className="h-4 w-4" />
              Start Your Practice
            </Link>
          </div>
        </AnimatedContent>
      </section>

      {/* Section 8 — Landing Footer */}
      <footer className="border-t border-white/10 bg-[#04060b]/90 px-5 py-10 sm:px-8">
        <div className="mx-auto grid max-w-6xl gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <DoctorLogo size="sm" />
              <span className="font-display text-base font-extrabold text-white">
                {APP_CONFIG.appName}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              Digital practice management and honest local discovery for independent doctors and
              their patients.
            </p>
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              No fake confirmations.
            </p>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Platform</p>
            <ul className="mt-3 space-y-2 text-xs text-slate-300">
              <li><a href="#what-is-locdoct" className="hover:text-cyan-300">About</a></li>
              <li><a href="#features" className="hover:text-cyan-300">Features</a></li>
              <li><Link to="/doctors" className="hover:text-cyan-300">Find Doctors</Link></li>
              <li><Link to="/medfind" className="hover:text-cyan-300">MedFind</Link></li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Accounts</p>
            <ul className="mt-3 space-y-2 text-xs text-slate-300">
              <li><Link to="/register" className="hover:text-cyan-300">Select Account Role</Link></li>
              <li><Link to="/register/patient" className="hover:text-cyan-300">Patient Sign Up</Link></li>
              <li><Link to="/register/doctor" className="hover:text-cyan-300">Doctor Sign Up</Link></li>
              <li><Link to="/login" className="hover:text-cyan-300">Sign In</Link></li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Trust &amp; Support</p>
            <ul className="mt-3 space-y-2 text-xs text-slate-300">
              <li><Link to="/status" className="hover:text-cyan-300">System Status &amp; Contact</Link></li>
              <li><Link to="/privacy" className="hover:text-cyan-300">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-cyan-300">Terms of Service</Link></li>
            </ul>
          </div>
        </div>
        <div className="mx-auto mt-8 flex max-w-6xl flex-col items-center justify-between gap-2 border-t border-white/10 pt-5 text-xs text-slate-500 sm:flex-row">
          <span>© {new Date().getFullYear()} {APP_CONFIG.appName}. Independent Practice Platform.</span>
          <span className="font-hand text-base text-slate-400">built with care</span>
        </div>
      </footer>
    </div>
  );
}
