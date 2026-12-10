interface DoctorLogoProps {
  className?: string;
  accent?: "teal" | "violet";
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASSES: Record<NonNullable<DoctorLogoProps["size"]>, string> = {
  sm: "h-8 w-8",
  md: "h-10 w-10",
  lg: "h-12 w-12",
};

/**
 * Custom LOCDOCT Doctor Emblem (coat, stethoscope, and medical head-mirror).
 */
export function DoctorLogo({
  className = "",
  accent = "teal",
  size = "md",
}: DoctorLogoProps) {
  const isViolet = accent === "violet";
  const gradId = isViolet ? "doc-logo-grad-violet" : "doc-logo-grad-teal";
  const coatId = isViolet ? "doc-logo-coat-violet" : "doc-logo-coat-teal";

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-label="LOCDOCT Doctor Logo"
      role="img"
      className={`${SIZE_CLASSES[size]} shrink-0 ${className}`.trim()}
    >
      <defs>
        <linearGradient id={gradId} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          {isViolet ? (
            <>
              <stop offset="0%" stopColor="#818cf8" />
              <stop offset="100%" stopColor="#a855f7" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#2dd4bf" />
              <stop offset="55%" stopColor="#22d3ee" />
              <stop offset="100%" stopColor="#0ea5e9" />
            </>
          )}
        </linearGradient>
        <linearGradient id={coatId} x1="16" y1="36" x2="48" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e0f2fe" />
        </linearGradient>
      </defs>

      <rect x="4" y="4" width="56" height="56" rx="16" fill={`url(#${gradId})`} />
      <rect
        x="4.75"
        y="4.75"
        width="54.5"
        height="54.5"
        rx="15.25"
        stroke="#ffffff"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />

      {/* Doctor head & head-mirror */}
      <circle cx="32" cy="24" r="9.5" fill="#0f172a" />
      <circle cx="32" cy="24.5" r="7.5" fill="#fde6d2" />
      <path d="M24 22c1-5 15-5 16 0-2-2.5-14-2.5-16 0Z" fill="#0f172a" />
      <circle cx="32" cy="17" r="4" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
      <circle cx="32" cy="17" r="1.4" fill={isViolet ? "#8b5cf6" : "#06b6d4"} />

      {/* White coat & lapel */}
      <path d="M16 54c0-10.5 7-17 16-17s16 6.5 16 17H16Z" fill={`url(#${coatId})`} />
      <path d="M26 37.5 32 45l6-7.5" fill={isViolet ? "#5b21b6" : "#0f766e"} />
      <path
        d="M26 37.5 29.5 47M38 37.5 34.5 47"
        stroke="#bae6fd"
        strokeWidth="1.4"
        strokeLinecap="round"
      />

      {/* Stethoscope */}
      <path
        d="M23.5 39.5c-1.5 6.5 2.5 10.5 8.5 10.5s10-4 8.5-10.5"
        stroke="#0f172a"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle
        cx="32"
        cy="50.5"
        r="2.6"
        fill={isViolet ? "#a855f7" : "#06b6d4"}
        stroke="#0f172a"
        strokeWidth="1.4"
      />

      {/* Medical cross pill */}
      <rect x="44" y="9" width="12" height="12" rx="4" fill="#05070d" />
      <path
        d="M50 12v6M47 15h6"
        stroke={isViolet ? "#c4b5fd" : "#2dd4bf"}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
