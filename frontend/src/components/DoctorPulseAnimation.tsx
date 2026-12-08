export function DoctorPulseAnimation() {
  return (
    <svg
      viewBox="0 0 560 460"
      role="img"
      aria-label="Animated illustration of a doctor with a pulsing stethoscope and heartbeat monitor"
      className="mx-auto h-auto w-full max-w-[560px] select-none"
    >
      <defs>
        <linearGradient id="hero-blob" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ccfbf1" />
          <stop offset="55%" stopColor="#f0fdfa" />
          <stop offset="100%" stopColor="#d1fae5" />
        </linearGradient>
        <linearGradient id="coat-gradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#f8fafc" />
        </linearGradient>
        <filter id="soft-shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="10" stdDeviation="12" floodColor="#0f172a" floodOpacity="0.08" />
        </filter>
      </defs>

      {/* Soft background */}
      <ellipse cx="290" cy="235" rx="245" ry="210" fill="url(#hero-blob)" />
      <circle
        cx="290"
        cy="235"
        r="175"
        fill="none"
        stroke="#99f6e4"
        strokeWidth="2"
        strokeDasharray="2 12"
        strokeLinecap="round"
        opacity="0.8"
      />
      <circle cx="290" cy="235" r="135" fill="none" stroke="#a7f3d0" strokeWidth="1.5" opacity="0.6" />

      {/* Decorative plus signs */}
      <g stroke="#5eead4" strokeWidth="3" strokeLinecap="round" opacity="0.7">
        <path d="M92 96v16M84 104h16" />
        <path d="M470 110v14M463 117h14" />
        <path d="M70 356v14M63 363h14" />
        <path d="M492 330v14M485 337h14" />
      </g>

      {/* Ground shadow */}
      <ellipse cx="290" cy="448" rx="120" ry="12" fill="#0f766e" opacity="0.08" />

      {/* Doctor */}
      <g>
        {/* Arms behind the coat */}
        <path d="M206 350c-20 22-27 48-22 72" stroke="#ffffff" strokeWidth="36" strokeLinecap="round" />
        <path d="M374 350c20 22 27 48 22 72" stroke="#ffffff" strokeWidth="36" strokeLinecap="round" />
        <circle cx="184" cy="428" r="13" fill="#f6c9a8" />
        <circle cx="396" cy="428" r="13" fill="#f6c9a8" />

        {/* Coat */}
        <path
          d="M196 448c-5-70 10-112 46-128h96c36 16 51 58 46 128Z"
          fill="url(#coat-gradient)"
          stroke="#e2e8f0"
          strokeWidth="2"
        />
        <path d="M242 320l48 46 48-46-14-6-34 32-34-32Z" fill="#0d9488" />
        <path d="M242 320l48 46-22 82" fill="none" stroke="#e2e8f0" strokeWidth="2" />
        <path d="M338 320l-48 46 22 82" fill="none" stroke="#e2e8f0" strokeWidth="2" />

        {/* Pocket + badge */}
        <rect x="220" y="382" width="46" height="34" rx="8" fill="#f8fafc" stroke="#e2e8f0" strokeWidth="2" />
        <path d="M232 392h22" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />
        <circle cx="358" cy="360" r="12" fill="#0d9488" />
        <path d="M358 353v14M351 360h14" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />

        {/* Neck + head */}
        <rect x="272" y="276" width="36" height="42" rx="16" fill="#eab08c" />
        <circle cx="232" cy="242" r="11" fill="#f6c9a8" />
        <circle cx="348" cy="242" r="11" fill="#f6c9a8" />
        <circle cx="290" cy="236" r="58" fill="#f6c9a8" />

        {/* Hair */}
        <path
          d="M234 234c-2-38 20-60 56-60s58 22 56 60c-6-16-14-26-24-32-10 10-24 14-38 14-18 0-32-6-42-16-4 10-7 21-8 34Z"
          fill="#1e293b"
        />
        <path d="M326 182c8-6 18-4 22 4" stroke="#1e293b" strokeWidth="6" strokeLinecap="round" fill="none" />

        {/* Face */}
        <circle cx="270" cy="234" r="5" fill="#1e293b" />
        <circle cx="310" cy="234" r="5" fill="#1e293b" />
        <circle cx="272" cy="232" r="1.6" fill="#ffffff" />
        <circle cx="312" cy="232" r="1.6" fill="#ffffff" />
        <path
          d="M260 220c5-4 12-4 17 0M303 220c5-4 12-4 17 0"
          stroke="#475569"
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />
        <path d="M274 254c6 8 26 8 32 0" stroke="#b45309" strokeWidth="3" strokeLinecap="round" fill="none" />
        <circle cx="256" cy="250" r="7" fill="#fda4af" opacity="0.35" />
        <circle cx="324" cy="250" r="7" fill="#fda4af" opacity="0.35" />

        {/* Stethoscope */}
        <path
          d="M256 302c-6 34 12 50 34 50s40-16 34-50"
          fill="none"
          stroke="#0f766e"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M324 302c10 28 16 52 2 76"
          fill="none"
          stroke="#0f766e"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="326" cy="386" r="16" fill="#0f766e" stroke="#ccfbf1" strokeWidth="4" />
        <circle cx="326" cy="386" r="7" fill="#99f6e4" />
        <circle
          cx="326"
          cy="386"
          r="18"
          fill="none"
          stroke="#2dd4bf"
          strokeWidth="3"
          className="transform-fill-box animate-pulse-ring motion-reduce:animate-none"
        />
      </g>

      {/* Floating heartbeat monitor */}
      <g
        filter="url(#soft-shadow)"
        className="animate-float motion-reduce:animate-none"
        style={{ animationDelay: "0.4s" }}
      >
        <rect x="368" y="66" width="170" height="110" rx="20" fill="#ffffff" stroke="#ccfbf1" strokeWidth="2" />
        <text x="388" y="94" fill="#64748b" fontSize="10" fontWeight="700" letterSpacing="1.5">
          HEART RATE
        </text>
        <text x="388" y="128" fill="#0f172a" fontSize="28" fontWeight="800">
          72
        </text>
        <text x="426" y="128" fill="#64748b" fontSize="10" fontWeight="600">
          BPM
        </text>
        <path
          d="M388 152h18l7-12 9 24 9-18 7 6h54"
          fill="none"
          stroke="#14b8a6"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="220"
          className="animate-ecg-draw motion-reduce:animate-none"
        />
      </g>

      {/* Floating heart card */}
      <g
        filter="url(#soft-shadow)"
        className="animate-float motion-reduce:animate-none"
        style={{ animationDelay: "1.1s" }}
      >
        <rect x="28" y="104" width="92" height="92" rx="22" fill="#ffffff" stroke="#fecdd3" strokeWidth="2" />
        <path
          d="M74 168c-14-12-24-21-24-32 0-8 6-14 14-14 4 0 8 2 10 5 2-3 6-5 10-5 8 0 14 6 14 14 0 11-10 20-24 32Z"
          fill="#fb7185"
          className="transform-fill-box animate-heartbeat motion-reduce:animate-none"
        />
      </g>

      {/* Floating verified card */}
      <g
        filter="url(#soft-shadow)"
        className="animate-float motion-reduce:animate-none"
        style={{ animationDelay: "0.7s" }}
      >
        <rect x="22" y="318" width="132" height="66" rx="18" fill="#ffffff" stroke="#ccfbf1" strokeWidth="2" />
        <circle cx="50" cy="351" r="16" fill="#ccfbf1" />
        <path d="M50 342l9 4v6c0 6-4 10-9 12-5-2-9-6-9-12v-6Z" fill="#0d9488" />
        <text x="76" y="347" fill="#0f172a" fontSize="12" fontWeight="700">
          Verified
        </text>
        <text x="76" y="362" fill="#64748b" fontSize="10">
          doctors only
        </text>
      </g>

      {/* Floating live slots card */}
      <g
        filter="url(#soft-shadow)"
        className="animate-float motion-reduce:animate-none"
        style={{ animationDelay: "1.6s" }}
      >
        <rect x="402" y="332" width="128" height="58" rx="16" fill="#ffffff" stroke="#ccfbf1" strokeWidth="2" />
        <circle cx="424" cy="361" r="5" fill="#10b981" className="animate-pulse motion-reduce:animate-none" />
        <text x="438" y="356" fill="#0f172a" fontSize="11" fontWeight="700">
          Live slots
        </text>
        <text x="438" y="371" fill="#64748b" fontSize="10">
          real availability
        </text>
      </g>
    </svg>
  );
}
