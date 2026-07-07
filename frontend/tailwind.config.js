/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#0B0F14",
          900: "#111820",
          800: "#1A232D",
          700: "#26313D",
          600: "#3A4756",
        },
        mist: {
          100: "#F5F7FA",
          200: "#E7ECF1",
          400: "#9AA7B4",
        },
        signal: {
          alpha: "#4F8EF7", // Alpha Workspace accent (cool blue)
          beta: "#F2A93B", // Beta Workspace accent (amber)
          admin: "#3FB68B", // Admin role accent (teal-green)
          danger: "#E15A5A",
        },
      },
      fontFamily: {
        display: ["'Space Grotesk'", "system-ui", "sans-serif"],
        body: ["'Inter'", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};
