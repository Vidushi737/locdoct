import { ArrowRight, UserPlus } from "lucide-react";
import { Link, Navigate } from "react-router-dom";
import { APP_CONFIG } from "../../app/config";
import AnimatedContent from "../../components/AnimatedContent";
import { DoctorMascot } from "../../components/DoctorMascot";
import ParticleText from "../../components/ParticleText";
import Particles from "../../components/Particles";
import { PulseRate } from "../../components/PulseRate";
import { useAuth } from "../../context/AuthContext";

export function HomePage() {
  const { user, isAuthenticated, isLoading } = useAuth();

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

  return (
    <div className="relative flex min-h-[100svh] w-full flex-col items-center justify-center overflow-hidden bg-[#05070d] px-5 py-16 text-slate-100 sm:px-8">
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

      <div className="relative z-10 flex w-full max-w-6xl flex-col items-center">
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

        <AnimatedContent
          trigger="mount"
          distance={24}
          duration={0.8}
          delay={0.4}
          stagger={0.1}
          blur={6}
          className="mt-10 flex w-full flex-col items-center justify-center gap-3 sm:mt-12 sm:w-auto sm:flex-row"
        >
          <Link
            to="/register/patient"
            className="group inline-flex w-full items-center justify-center gap-2 rounded-full bg-cyan-300 px-8 py-3.5 text-sm font-semibold text-slate-950 shadow-glow-cyan transition hover:bg-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#05070d] sm:w-auto"
          >
            <UserPlus className="h-4 w-4" />
            Create account
          </Link>
          <Link
            to="/doctors"
            className="group inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-8 py-3.5 text-sm font-semibold text-white backdrop-blur transition hover:border-white/25 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#05070d] sm:w-auto"
          >
            Know more
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </AnimatedContent>
      </div>
    </div>
  );
}
