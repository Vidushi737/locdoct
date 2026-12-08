/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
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
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-10px)" },
        },
      },
      animation: {
        "pulse-ring": "pulse-ring 2.4s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        heartbeat: "heartbeat 1.8s ease-in-out infinite",
        "ecg-draw": "ecg-draw 3.2s ease-in-out infinite",
        float: "float 5s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
