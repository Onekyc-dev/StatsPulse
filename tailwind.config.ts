import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#FFFFFF", 900: "#FFFFFF", 800: "#F5F6F8", 700: "#ECEEF1" },
        pulse: { 300: "#F87171", 400: "#EF4444", 500: "#E53935", 600: "#B91C1C" },
        win: "#16A34A",
        draw: "#D97706",
        loss: "#DC2626",
        away: "#2563EB"
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "system-ui", "sans-serif"]
      }
    }
  },
  plugins: []
};

export default config;
