import type { ReactNode } from "react";

export function ScribbleUnderline({
  children,
  color = "#22d3ee",
  className = "",
}: {
  children: ReactNode;
  color?: string;
  className?: string;
}) {
  return (
    <span className={`relative inline-block ${className}`.trim()}>
      <span className="relative z-10">{children}</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 220 18"
        preserveAspectRatio="none"
        className="pointer-events-none absolute -bottom-1.5 left-0 h-3 w-full overflow-visible"
      >
        <path
          d="M4 12 C56 3, 148 3, 216 11"
          fill="none"
          stroke={color}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeDasharray="360"
          className="animate-scribble-draw motion-reduce:animate-none"
        />
      </svg>
    </span>
  );
}

export function ScribbleCircle({
  children,
  color = "#f59e0b",
  className = "",
}: {
  children: ReactNode;
  color?: string;
  className?: string;
}) {
  return (
    <span className={`relative inline-block px-2 ${className}`.trim()}>
      <span className="relative z-10">{children}</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 180 54"
        preserveAspectRatio="none"
        className="pointer-events-none absolute -inset-x-1 -inset-y-1 h-[calc(100%+8px)] w-[calc(100%+8px)] overflow-visible"
      >
        <path
          d="M14 28 C10 10, 62 4, 98 6 C146 8, 174 16, 171 30 C168 45, 112 50, 74 47 C30 44, 6 38, 12 22"
          fill="none"
          stroke={color}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray="420"
          className="animate-scribble-draw motion-reduce:animate-none"
        />
      </svg>
    </span>
  );
}

export function ScribbleArrow({
  className = "",
  color = "#5eead4",
}: {
  className?: string;
  color?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 84 44"
      className={`pointer-events-none h-9 w-16 ${className}`.trim()}
    >
      <path
        d="M4 10 C28 6, 52 16, 70 30 M58 32 L73 32 L69 17"
        fill="none"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="180"
        className="animate-scribble-draw motion-reduce:animate-none"
      />
    </svg>
  );
}

export function HandwrittenNote({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-hand text-xl tracking-wide text-amber-200/90 ${className}`.trim()}
    >
      {text}
    </span>
  );
}
