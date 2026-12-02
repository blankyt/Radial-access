import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'sans-serif',
        ],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
        arcane: ['"Cinzel"', 'Georgia', '"Times New Roman"', 'serif'],
        runic: ['"Noto Sans Runic"', '"Cinzel"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
