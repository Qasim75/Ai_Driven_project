import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        violet: { DEFAULT: "#8B5CF6", deep: "#6D28D9", lav: "#C4B5FD" },
        ink: { DEFAULT: "#100B1F", surface: "#1B1430", raised: "#251B3D", line: "#33284F" },
        text: { DEFAULT: "#F5F3FF", muted: "#A69BBF" },
        ok: "#34D399",
        bad: "#FB7185",
        warn: "#FBBF24",
      },
      fontFamily: {
        display: ['"Space Grotesk Variable"', "system-ui", "sans-serif"],
        sans: ['"Inter Variable"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono Variable"', "ui-monospace", "monospace"],
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(139,92,246,.35), 0 8px 40px -12px rgba(139,92,246,.45)",
      },
      keyframes: {
        drift: { "0%": { transform: "translateY(0)" }, "100%": { transform: "translateY(-50%)" } },
        blink: { "50%": { opacity: "0" } },
      },
      animation: { drift: "drift 40s linear infinite", blink: "blink 1s step-end infinite" },
    },
  },
  plugins: [],
} satisfies Config;
