import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          50: "#f4f6f5",
          100: "#e4e9e7",
          200: "#c9d3cf",
          300: "#a3b4ad",
          400: "#778f86",
          500: "#5b736a",
          600: "#475c55",
          700: "#3a4a45",
          800: "#313e3a",
          900: "#2a3532",
          950: "#151c1a",
        },
        accent: {
          DEFAULT: "#c45c26",
          soft: "#e8a078",
          deep: "#8f3d14",
        },
        paper: {
          DEFAULT: "#f7f3ec",
          muted: "#efe8dc",
          card: "#fffdf9",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      boxShadow: {
        soft: "0 18px 40px -28px rgba(21, 28, 26, 0.45)",
      },
      backgroundImage: {
        grain:
          "radial-gradient(circle at 20% 20%, rgba(196,92,38,0.08), transparent 40%), radial-gradient(circle at 80% 0%, rgba(47,74,62,0.12), transparent 35%), linear-gradient(160deg, #f7f3ec 0%, #efe8dc 45%, #e7efe9 100%)",
      },
    },
  },
  plugins: [],
};

export default config;
