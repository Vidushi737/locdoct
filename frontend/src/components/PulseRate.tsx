interface PulseRateProps {
  className?: string;
}

const PULSE_PATH = [
  "M0 120",
  "H120",
  "L134 120 L144 94 L156 158 L170 48 L184 140 L196 120",
  "H360",
  "L374 120 L384 94 L396 158 L410 48 L424 140 L436 120",
  "H600",
  "L614 120 L624 94 L636 158 L650 48 L664 140 L676 120",
  "H840",
  "L854 120 L864 94 L876 158 L890 48 L904 140 L916 120",
  "H1080",
  "L1094 120 L1104 94 L1116 158 L1130 48 L1144 140 L1156 120",
  "H1200",
].join(" ");

export function PulseRate({ className = "" }: PulseRateProps) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 ${className}`.trim()}
    >
      <svg
        viewBox="0 0 1200 240"
        preserveAspectRatio="none"
        className="h-[190px] w-full overflow-visible sm:h-[230px]"
      >
        <defs>
          <linearGradient id="pulse-stroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#5eead4" stopOpacity="0" />
            <stop offset="14%" stopColor="#5eead4" stopOpacity="0.65" />
            <stop offset="52%" stopColor="#22d3ee" stopOpacity="0.95" />
            <stop offset="86%" stopColor="#a78bfa" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#a78bfa" stopOpacity="0" />
          </linearGradient>
          <filter id="pulse-glow" x="-20%" y="-80%" width="140%" height="260%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <path
          d={PULSE_PATH}
          fill="none"
          stroke="rgba(94, 234, 212, 0.3)"
          strokeWidth="1.5"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={PULSE_PATH}
          fill="none"
          stroke="url(#pulse-stroke)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="170 830"
          pathLength={1000}
          filter="url(#pulse-glow)"
          vectorEffect="non-scaling-stroke"
          className="animate-ecg-trace motion-reduce:animate-none"
        />
      </svg>
    </div>
  );
}
