/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "sans-serif",
        ],
        display: ['"Geist"', '"Plus Jakarta Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        hand: ['"Caveat"', "cursive"],
        mono: ['"Geist Mono"', "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      keyframes: {
        "pulse-ring": {
          "0%": { transform: "scale(0.85)", opacity: "0.8" },
          "75%, 100%": { transform: "scale(1.9)", opacity: "0" },
        },
        heartbeat: {
          "0%, 100%": { transform: "scale(1)" },
          "12%": { transform: "scale(1.12)" },
          "24%": { transform: "scale(1)" },
          "36%": { transform: "scale(1.12)" },
          "52%": { transform: "scale(1)" },
        },
        "ecg-draw": {
          "0%": { strokeDashoffset: "220" },
          "55%, 100%": { strokeDashoffset: "0" },
        },
        "ecg-run": {
          "0%": { strokeDashoffset: "0" },
          "100%": { strokeDashoffset: "-100" },
        },
        "ecg-trace": {
          "0%": { strokeDashoffset: "1000" },
          "100%": { strokeDashoffset: "0" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-10px)" },
        },
        "float-slow": {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-14px)" },
        },
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(24px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        "pop-in": {
          "0%": { opacity: "0", transform: "scale(0.72) translateY(14px)" },
          "62%": { opacity: "1", transform: "scale(1.04) translateY(0)" },
          "100%": { opacity: "1", transform: "scale(1) translateY(0)" },
        },
        "rise-in": {
          "0%": { opacity: "0", transform: "translateY(48px) scale(0.94)" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "menu-in": {
          "0%": { opacity: "0", transform: "translateY(-10px) scale(0.98)" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "doctor-wave": {
          "0%, 100%": { transform: "rotate(0deg)" },
          "18%": { transform: "rotate(14deg)" },
          "36%": { transform: "rotate(-4deg)" },
          "54%": { transform: "rotate(12deg)" },
          "72%": { transform: "rotate(-2deg)" },
        },
        blink: {
          "0%, 92%, 100%": { transform: "scaleY(1)" },
          "96%": { transform: "scaleY(0.08)" },
        },
        orbit: {
          "0%": { transform: "rotate(0deg)" },
          "100%": { transform: "rotate(360deg)" },
        },
        "orbit-reverse": {
          "0%": { transform: "rotate(360deg)" },
          "100%": { transform: "rotate(0deg)" },
        },
        aurora: {
          "0%, 100%": { transform: "translate3d(0, 0, 0) scale(1)" },
          "50%": { transform: "translate3d(4%, -4%, 0) scale(1.1)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "200% 0" },
          "100%": { backgroundPosition: "-200% 0" },
        },
        "scroll-dot": {
          "0%": { transform: "translateY(0)", opacity: "0" },
          "35%": { opacity: "1" },
          "100%": { transform: "translateY(10px)", opacity: "0" },
        },
        marquee: {
          "0%": { transform: "translateX(0)" },
          "100%": { transform: "translateX(-50%)" },
        },
        "liquid-morph": {
          "0%, 100%": { borderRadius: "58% 42% 62% 38% / 44% 56% 44% 56%", transform: "translateY(0) scale(1)" },
          "50%": { borderRadius: "42% 58% 40% 60% / 58% 42% 58% 42%", transform: "translateY(-8px) scale(1.03)" },
        },
        "droplet-float": {
          "0%, 100%": { transform: "translateY(0) rotate(0deg) scale(1)" },
          "50%": { transform: "translateY(-12px) rotate(4deg) scale(1.06)" },
        },
        "scribble-draw": {
          "0%": { strokeDashoffset: "360" },
          "100%": { strokeDashoffset: "0" },
        },
      },
      animation: {
        "pulse-ring": "pulse-ring 2.4s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        heartbeat: "heartbeat 1.8s ease-in-out infinite",
        "ecg-draw": "ecg-draw 3.2s ease-in-out infinite",
        "ecg-run": "ecg-run 3.6s linear infinite",
        "ecg-trace": "ecg-trace 4.8s linear infinite",
        float: "float 5s ease-in-out infinite",
        "float-slow": "float-slow 6s ease-in-out infinite",
        "fade-up": "fade-up 0.75s cubic-bezier(0.22, 1, 0.36, 1) both",
        "fade-in": "fade-in 0.6s ease-out both",
        "pop-in": "pop-in 0.7s cubic-bezier(0.22, 1, 0.36, 1) both",
        "rise-in": "rise-in 0.9s cubic-bezier(0.22, 1, 0.36, 1) both",
        "menu-in": "menu-in 0.25s cubic-bezier(0.22, 1, 0.36, 1) both",
        "doctor-wave": "doctor-wave 3.2s ease-in-out 1.2s infinite",
        blink: "blink 5.4s ease-in-out infinite",
        orbit: "orbit 32s linear infinite",
        "orbit-reverse": "orbit-reverse 26s linear infinite",
        aurora: "aurora 16s ease-in-out infinite",
        shimmer: "shimmer 2.8s linear infinite",
        "scroll-dot": "scroll-dot 1.8s ease-in-out infinite",
        marquee: "marquee 30s linear infinite",
        "liquid-morph": "liquid-morph 9s ease-in-out infinite",
        "droplet-float": "droplet-float 5.5s ease-in-out infinite",
        "scribble-draw": "scribble-draw 1.4s cubic-bezier(0.22, 1, 0.36, 1) forwards",
      },
    },
  },
  plugins: [],
};
