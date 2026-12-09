interface DoctorMascotProps {
  className?: string;
}

export function DoctorMascot({ className = "" }: DoctorMascotProps) {
  return (
    <div aria-hidden="true" className={`doctor-mascot pointer-events-none select-none ${className}`.trim()}>
      <span className="pointer-events-none absolute inset-2 -z-10 rounded-full bg-teal-400/20 blur-2xl" />

      <svg viewBox="0 0 200 230" className="h-auto w-full overflow-visible">
        <defs>
          <linearGradient id="mascot-halo" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0f766e" stopOpacity="0.55" />
            <stop offset="55%" stopColor="#0e7490" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.28" />
          </linearGradient>
          <linearGradient id="mascot-coat" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#e2e8f0" />
          </linearGradient>
        </defs>

        <circle
          cx="100"
          cy="116"
          r="86"
          fill="url(#mascot-halo)"
          stroke="rgba(94, 234, 212, 0.22)"
          strokeWidth="1"
        />
        <circle
          cx="100"
          cy="116"
          r="86"
          fill="none"
          stroke="#2dd4bf"
          strokeWidth="1"
          strokeDasharray="2 11"
          className="animate-orbit motion-reduce:animate-none"
          style={{ transformBox: "view-box", transformOrigin: "100px 116px" }}
        />

        <g className="animate-float-slow motion-reduce:animate-none">
          <ellipse cx="100" cy="214" rx="46" ry="6" fill="#000000" opacity="0.35" />

          {/* Waving arm */}
          <g
            className="animate-doctor-wave motion-reduce:animate-none"
            style={{ transformBox: "view-box", transformOrigin: "68px 160px" }}
          >
            <path
              d="M70 168c-12-16-16-36-12-52"
              fill="none"
              stroke="#f8fafc"
              strokeWidth="16"
              strokeLinecap="round"
            />
            <circle cx="58" cy="110" r="8" fill="#f3c9a8" />
            <path
              d="M54 106l-2-5M58 104v-5M62 106l2-5"
              stroke="#f3c9a8"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </g>

          {/* Coat */}
          <path
            d="M62 210c-3-40 5-62 24-70h28c19 8 27 30 24 70Z"
            fill="url(#mascot-coat)"
            stroke="#e2e8f0"
            strokeWidth="1.5"
          />
          <path d="M86 140l14 16 14-16-5-2-9 9-9-9Z" fill="#0d9488" />
          <path d="M86 140l14 16-7 40M114 140l-14 16 7 40" fill="none" stroke="#e2e8f0" strokeWidth="1.2" />

          {/* Stethoscope */}
          <path
            d="M84 152c-4 18 6 28 16 28s20-10 16-28"
            fill="none"
            stroke="#0f766e"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M116 152c5 15 8 27 1 38"
            fill="none"
            stroke="#0f766e"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <circle cx="117" cy="194" r="7" fill="#0f766e" stroke="#99f6e4" strokeWidth="2" />

          {/* Head */}
          <rect x="92" y="120" width="16" height="22" rx="8" fill="#e8b18c" />
          <circle cx="100" cy="100" r="30" fill="#f3c9a8" />
          <path
            d="M70 98c0-20 13-32 30-32s30 12 30 32c-4-8-8-13-13-16-5 5-11 7-17 7-8 0-14-3-18-8-3 5-5 10-6 17Z"
            fill="#1f2b3d"
          />
          <g
            className="animate-blink motion-reduce:animate-none"
            style={{ transformBox: "view-box", transformOrigin: "100px 100px" }}
          >
            <circle cx="89" cy="99" r="2.8" fill="#1e293b" />
            <circle cx="111" cy="99" r="2.8" fill="#1e293b" />
          </g>
          <path
            d="M84 91c3-2 7-2 10 0M106 91c3-2 7-2 10 0"
            fill="none"
            stroke="#475569"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M92 110c4 5 12 5 16 0"
            fill="none"
            stroke="#b45309"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="78" cy="108" r="4" fill="#fda4af" opacity="0.4" />
          <circle cx="122" cy="108" r="4" fill="#fda4af" opacity="0.4" />
        </g>

        <circle
          cx="100"
          cy="116"
          r="92"
          fill="none"
          stroke="#2dd4bf"
          strokeWidth="1.5"
          className="animate-pulse-ring motion-reduce:animate-none"
          style={{ transformBox: "view-box", transformOrigin: "100px 116px" }}
        />
      </svg>

      <span className="absolute -right-1 top-1 rounded-full border border-teal-300/30 bg-[#05070d]/90 px-2 py-0.5 font-mono text-[8px] uppercase tracking-[0.18em] text-teal-200 shadow-lg">
        Hi
      </span>
    </div>
  );
}
