// Tailwind CSS v4 configuration.
// In v4, the primary configuration mechanism is CSS-based (@theme in index.css).
// This file is retained for IDE tooling support and potential v4 plugin configuration.
//
// Content scanning is handled automatically by @tailwindcss/vite.
// Theme customization: add @theme { ... } blocks in src/index.css.

import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {},
  },
  plugins: [],
} satisfies Config;
