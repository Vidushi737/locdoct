import { useState } from "react";
import { ArrowRight, CheckCircle2, HeartPulse, Stethoscope } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import AnimatedContent from "../../components/AnimatedContent";
import { LiquidDropBackdrop } from "../../components/LiquidDrops";
import { ScribbleUnderline } from "../../components/ScribbleDecoration";

export function RoleSelectionPage() {
  const [selectedRole, setSelectedRole] = useState<"PATIENT" | "DOCTOR">("PATIENT");
  const navigate = useNavigate();

  const handleContinue = () => {
    navigate(selectedRole === "DOCTOR" ? "/register/doctor" : "/register/patient");
  };

  return (
    <section className="relative mx-auto max-w-4xl py-6">
      <LiquidDropBackdrop subtle />
      <AnimatedContent distance={24} className="relative z-10 space-y-8">
        <div className="text-center">
          <p className="font-hand text-2xl text-amber-200">first, tell us who you are</p>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-white sm:text-4xl">
            Choose your <ScribbleUnderline color="#22d3ee">LOCDOCT role</ScribbleUnderline>
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            Accounts are permanently role-scoped between independent Patients and Doctors.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <button
            type="button"
            onClick={() => setSelectedRole("PATIENT")}
            aria-pressed={selectedRole === "PATIENT"}
            className={[
              "group relative rounded-3xl border p-7 text-left transition duration-300 hover:-translate-y-1",
              selectedRole === "PATIENT"
                ? "border-cyan-300 bg-cyan-400/10 shadow-glow-cyan ring-1 ring-cyan-300/60"
                : "glass-dark border-white/15 hover:border-white/30",
            ].join(" ")}
          >
            <div className="flex items-start justify-between">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-300/15 text-cyan-300 ring-1 ring-cyan-300/30 transition-transform group-hover:scale-105">
                <HeartPulse className="h-6 w-6" />
              </span>
              {selectedRole === "PATIENT" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-cyan-300 px-2.5 py-0.5 text-[11px] font-bold text-slate-950">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Selected
                </span>
              )}
            </div>
            <h2 className="mt-5 font-display text-2xl font-bold text-white">Patient</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              I am looking for doctors and want to book appointments.
            </p>
            <p className="mt-4 text-xs text-cyan-200/80">
              Discover clinics by city/pincode/area, book live slots, and manage prescriptions.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSelectedRole("DOCTOR")}
            aria-pressed={selectedRole === "DOCTOR"}
            className={[
              "group relative rounded-3xl border p-7 text-left transition duration-300 hover:-translate-y-1",
              selectedRole === "DOCTOR"
                ? "border-violet-300 bg-violet-400/15 shadow-[0_18px_50px_-20px_rgba(167,139,250,0.45)] ring-1 ring-violet-300/60"
                : "glass-dark border-white/15 hover:border-white/30",
            ].join(" ")}
          >
            <div className="flex items-start justify-between">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-400/15 text-violet-300 ring-1 ring-violet-300/30 transition-transform group-hover:scale-105">
                <Stethoscope className="h-6 w-6" />
              </span>
              {selectedRole === "DOCTOR" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-violet-300 px-2.5 py-0.5 text-[11px] font-bold text-slate-950">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Selected
                </span>
              )}
            </div>
            <h2 className="mt-5 font-display text-2xl font-bold text-white">Doctor</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              I am a doctor and want to manage my independent medical practice.
            </p>
            <p className="mt-4 text-xs text-violet-200/80">
              Set up your clinic chamber, schedule availability, accept bookings, and consult patients.
            </p>
          </button>
        </div>

        <div className="flex flex-col items-center gap-4 pt-2">
          <button
            type="button"
            onClick={handleContinue}
            className="inline-flex items-center gap-2 rounded-full bg-cyan-300 px-8 py-3.5 text-sm font-bold text-slate-950 shadow-glow-cyan transition hover:bg-cyan-200"
          >
            Continue as {selectedRole === "DOCTOR" ? "Doctor" : "Patient"}
            <ArrowRight className="h-4 w-4" />
          </button>
          <p className="text-xs text-slate-400">
            Already registered?{" "}
            <Link to="/login" className="font-semibold text-cyan-300 hover:underline">
              Sign in here
            </Link>
          </p>
        </div>
      </AnimatedContent>
    </section>
  );
}
