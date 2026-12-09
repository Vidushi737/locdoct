import {
  BadgeCheck,
  CalendarCheck2,
  LayoutDashboard,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import type { CSSProperties } from "react";

interface CapabilityChip {
  icon: LucideIcon;
  title: string;
  detail: string;
  tone: string;
  position: string;
  delay: string;
  floatDelay: string;
}

const capabilityChips: CapabilityChip[] = [
  {
    icon: BadgeCheck,
    title: "Verified doctors",
    detail: "Council-checked",
    tone: "bg-teal-400/10 text-teal-300 ring-teal-400/20",
    position: "left-0 top-[16%]",
    delay: "0.65s",
    floatDelay: "0s",
  },
  {
    icon: CalendarCheck2,
    title: "Live slots",
    detail: "Real availability",
    tone: "bg-cyan-400/10 text-cyan-300 ring-cyan-400/20",
    position: "right-0 top-[5%]",
    delay: "0.85s",
    floatDelay: "1.4s",
  },
  {
    icon: ShieldCheck,
    title: "Real confirmations",
    detail: "No fake bookings",
    tone: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/20",
    position: "left-0 bottom-[13%]",
    delay: "1.05s",
    floatDelay: "2.2s",
  },
  {
    icon: LayoutDashboard,
    title: "Practice workspace",
    detail: "Chambers & schedules",
    tone: "bg-violet-400/10 text-violet-300 ring-violet-400/20",
    position: "right-0 bottom-[4%]",
    delay: "1.25s",
    floatDelay: "0.7s",
  },
];

function Chip({ icon: Icon, title, detail, tone }: Omit<CapabilityChip, "position" | "delay" | "floatDelay">) {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#0a111b]/85 px-3 py-2.5 shadow-[0_16px_40px_-20px_rgba(0,0,0,0.8)] backdrop-blur-xl">
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ring-1 ${tone}`}>
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-[11px] font-semibold leading-tight text-white sm:whitespace-nowrap">
          {title}
        </span>
        <span className="block text-[10px] leading-tight text-slate-400 sm:whitespace-nowrap">
          {detail}
        </span>
      </span>
    </div>
  );
}

export function DoctorHeroScene() {
  const waveStyle: CSSProperties = {
    transformBox: "view-box",
    transformOrigin: "214px 354px",
  };
  const orbitStyle: CSSProperties = {
    transformBox: "view-box",
    transformOrigin: "280px 256px",
  };

  return (
    <div className="relative mx-auto w-full max-w-[560px] select-none">
      {/* Halo */}
      <div className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center">
        <div className="h-[78%] w-[78%] rounded-full bg-gradient-to-br from-teal-400/20 via-cyan-400/10 to-violet-400/20 blur-3xl" />
      </div>

      <svg
        viewBox="0 0 560 520"
        role="img"
        aria-label="Animated illustration of a smiling doctor waving, surrounded by cards for verified doctors, live slots, real confirmations, and the practice workspace"
        className="mx-auto h-auto w-full"
      >
        <defs>
          <linearGradient id="scene-blob" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0c1a1d" />
            <stop offset="52%" stopColor="#08111a" />
            <stop offset="100%" stopColor="#0c1220" />
          </linearGradient>
          <linearGradient id="scene-coat" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#f1f5f9" />
          </linearGradient>
          <linearGradient id="scene-scrub" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#14b8a6" />
            <stop offset="100%" stopColor="#0f766e" />
          </linearGradient>
          <filter id="scene-shadow" x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="12" stdDeviation="14" floodColor="#000000" floodOpacity="0.45" />
          </filter>
        </defs>

        {/* Soft background */}
        <ellipse cx="280" cy="256" rx="238" ry="224" fill="url(#scene-blob)" />

        {/* Orbit rings */}
        <circle
          cx="280"
          cy="256"
          r="192"
          fill="none"
          stroke="#2dd4bf"
          strokeWidth="2"
          strokeDasharray="3 14"
          opacity="0.45"
          strokeLinecap="round"
          className="animate-orbit motion-reduce:animate-none"
          style={orbitStyle}
        />
        <circle cx="280" cy="256" r="154" fill="none" stroke="#2dd4bf" strokeWidth="1.5" opacity="0.25" />
        <circle
          cx="280"
          cy="256"
          r="154"
          fill="none"
          stroke="#5eead4"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray="2 480"
          className="animate-orbit-reverse motion-reduce:animate-none"
          style={orbitStyle}
        />
        <g
          className="animate-orbit motion-reduce:animate-none"
          style={orbitStyle}
        >
          <circle cx="280" cy="64" r="5" fill="#5eead4" />
          <circle cx="90" cy="360" r="4" fill="#a78bfa" opacity="0.8" />
        </g>

        {/* Decorative plus signs */}
        <g stroke="#5eead4" strokeWidth="3" strokeLinecap="round" opacity="0.45">
          <path d="M84 104v16M76 112h16" />
          <path d="M472 120v14M465 127h14" />
          <path d="M62 386v14M55 393h14" />
          <path d="M494 348v14M487 355h14" />
        </g>

        {/* Ground shadow */}
        <ellipse cx="280" cy="498" rx="124" ry="12" fill="#000000" opacity="0.4" />

        {/* Doctor */}
        <g className="animate-rise-in motion-reduce:animate-none" style={{ animationDelay: "0.15s" }}>
          <g className="animate-float-slow motion-reduce:animate-none" style={{ animationDelay: "0.9s" }}>
            {/* Waving arm (behind the coat) */}
            <g className="animate-doctor-wave motion-reduce:animate-none" style={waveStyle}>
              <path
                d="M214 354c-20-20-32-48-27-78"
                fill="none"
                stroke="#ffffff"
                strokeWidth="34"
                strokeLinecap="round"
              />
              <circle cx="188" cy="272" r="14" fill="#f3c9a8" />
              <path d="M181 266l-4-8M188 262v-8M196 266l4-8" stroke="#f3c9a8" strokeWidth="5" strokeLinecap="round" />
            </g>

            {/* Right arm */}
            <path
              d="M366 354c22 20 30 46 24 72"
              fill="none"
              stroke="#ffffff"
              strokeWidth="36"
              strokeLinecap="round"
            />
            <circle cx="392" cy="432" r="13" fill="#f3c9a8" />

            {/* Coat */}
            <path
              d="M196 470c-6-72 10-114 46-130h96c36 16 52 58 46 130Z"
              fill="url(#scene-coat)"
              stroke="#e2e8f0"
              strokeWidth="2"
            />
            <path d="M242 340l48 44 48-44-16-6-32 30-32-30Z" fill="url(#scene-scrub)" />
            <path d="M242 340l48 44-24 84" fill="none" stroke="#e2e8f0" strokeWidth="2" />
            <path d="M338 340l-48 44 24 84" fill="none" stroke="#e2e8f0" strokeWidth="2" />

            {/* Pocket + badge */}
            <rect x="220" y="402" width="48" height="34" rx="8" fill="#f8fafc" stroke="#e2e8f0" strokeWidth="2" />
            <path d="M232 412h24" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />
            <path d="M232 420h16" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" />
            <circle cx="358" cy="378" r="12" fill="#0d9488" />
            <path d="M358 371v14M351 378h14" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />

            {/* Neck + head */}
            <rect x="262" y="288" width="36" height="44" rx="16" fill="#e8b18c" />
            <circle cx="222" cy="250" r="11" fill="#f3c9a8" />
            <circle cx="338" cy="250" r="11" fill="#f3c9a8" />
            <circle cx="280" cy="244" r="58" fill="#f3c9a8" />

            {/* Hair */}
            <path
              d="M224 242c-2-38 20-60 56-60s58 22 56 60c-6-16-14-26-24-32-10 10-24 14-38 14-18 0-32-6-42-16-4 10-7 21-8 34Z"
              fill="#243247"
            />
            <path
              d="M316 190c8-6 18-4 22 4"
              stroke="#243247"
              strokeWidth="6"
              strokeLinecap="round"
              fill="none"
            />

            {/* Face */}
            <g
              className="animate-blink motion-reduce:animate-none"
              style={{ transformBox: "view-box", transformOrigin: "280px 242px" }}
            >
              <circle cx="260" cy="242" r="5" fill="#1e293b" />
              <circle cx="300" cy="242" r="5" fill="#1e293b" />
              <circle cx="262" cy="240" r="1.6" fill="#ffffff" />
              <circle cx="302" cy="240" r="1.6" fill="#ffffff" />
            </g>
            <path
              d="M250 228c5-4 12-4 17 0M293 228c5-4 12-4 17 0"
              stroke="#475569"
              strokeWidth="3"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M264 262c6 8 26 8 32 0"
              stroke="#b45309"
              strokeWidth="3"
              strokeLinecap="round"
              fill="none"
            />
            <circle cx="246" cy="258" r="7" fill="#fda4af" opacity="0.35" />
            <circle cx="314" cy="258" r="7" fill="#fda4af" opacity="0.35" />

            {/* Stethoscope */}
            <path
              d="M246 310c-6 34 12 50 34 50s40-16 34-50"
              fill="none"
              stroke="#0f766e"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              d="M314 310c10 28 16 52 2 76"
              fill="none"
              stroke="#0f766e"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <circle cx="316" cy="394" r="16" fill="#0f766e" stroke="#ccfbf1" strokeWidth="4" />
            <circle cx="316" cy="394" r="7" fill="#99f6e4" />
            <circle
              cx="316"
              cy="394"
              r="18"
              fill="none"
              stroke="#2dd4bf"
              strokeWidth="3"
              className="transform-fill-box animate-pulse-ring motion-reduce:animate-none"
            />
          </g>
        </g>

        {/* Floating heart-rate card */}
        <g
          filter="url(#scene-shadow)"
          className="animate-float motion-reduce:animate-none"
          style={{ animationDelay: "0.4s" }}
        >
          <rect x="404" y="196" width="132" height="84" rx="18" fill="#0a111b" stroke="#1e3a3a" strokeWidth="2" />
          <text x="420" y="219" fill="#64748b" fontSize="8" fontWeight="700" letterSpacing="1.4">
            HEART RATE
          </text>
          <text x="420" y="246" fill="#f8fafc" fontSize="22" fontWeight="800">
            72
          </text>
          <text x="450" y="246" fill="#64748b" fontSize="8" fontWeight="600">
            BPM
          </text>
          <path
            d="M420 262h14l5-9 7 18 7-13 5 4h50"
            fill="none"
            stroke="#5eead4"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="200"
            className="animate-ecg-draw motion-reduce:animate-none"
          />
        </g>
      </svg>

      {/* Capability cards that pop in on load */}
      {capabilityChips.map((chip) => (
        <div
          key={chip.title}
          className={`absolute hidden animate-pop-in sm:block ${chip.position}`}
          style={{ animationDelay: chip.delay }}
        >
          <div className="animate-float-slow motion-reduce:animate-none" style={{ animationDelay: chip.floatDelay }}>
            <Chip {...chip} />
          </div>
        </div>
      ))}

      {/* Mobile capability strip */}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:hidden">
        {capabilityChips.map((chip, index) => (
          <div
            key={chip.title}
            className="min-w-0 animate-pop-in"
            style={{ animationDelay: `${0.4 + index * 0.12}s` }}
          >
            <Chip {...chip} />
          </div>
        ))}
      </div>
    </div>
  );
}
