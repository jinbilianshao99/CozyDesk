import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        "cozy-paper": "var(--cozy-paper)",
        "cozy-beige": "var(--cozy-beige)",
        "cozy-peach": "var(--cozy-peach)",
        "cozy-sakura": "var(--cozy-sakura)",
        "cozy-cocoa": "var(--cozy-cocoa)",
        "cozy-latte": "var(--cozy-latte)",
        "cozy-sky": "var(--cozy-sky)",
        "cozy-coral": "var(--cozy-coral)",
        "cozy-star": "var(--cozy-star)",
        "cozy-star-stroke": "var(--cozy-star-stroke)",
        "cozy-border": "var(--cozy-border)",
        "cozy-sage": "var(--cozy-sage)",
        "cozy-lavender": "var(--cozy-lavender)",
        "cozy-mint": "var(--cozy-mint)",
        "cozy-mint-border": "var(--cozy-mint-border)",
        "cozy-sakura-paper": "var(--cozy-sakura-paper)",
        "cozy-sakura-border": "var(--cozy-sakura-border)",
      },
      borderRadius: {
        journal: "18px",
      },
      boxShadow: {
        journal: "0 8px 24px rgba(138, 102, 82, 0.08)",
        "journal-sm": "0 4px 12px rgba(138, 102, 82, 0.06)",
      },
      fontFamily: {
        display: [
          '"Fredoka"',
          '"Quicksand"',
          '"LXGW WenKai"',
          '"PingFang SC"',
          '"Microsoft YaHei UI"',
          "sans-serif",
        ],
        sans: [
          '"Quicksand"',
          '"LXGW WenKai"',
          '"PingFang SC"',
          '"Microsoft YaHei UI"',
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
