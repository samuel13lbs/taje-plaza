import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        plaza: {
          50: "#fdfaf6",
          100: "#f9f1e6",
          200: "#f1dfc7",
          300: "#e6c59e",
          400: "#d8a46f",
          500: "#cc894b",
          600: "#be723e",
          700: "#9e5935",
          800: "#804830",
          900: "#683c29",
          950: "#381e14",
        },
      },
    },
  },
  plugins: [],
};

export default config;
