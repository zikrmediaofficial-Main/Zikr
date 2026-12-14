import type { Config } from 'tailwindcss';
import typography from '@tailwindcss/typography';
import animate from 'tailwindcss-animate';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          emerald: 'var(--brand-emerald, #0E4B45)',
          emeraldDeep: 'var(--brand-emeraldDeep, #072E2A)',
          gold: 'var(--brand-gold, #C7A86B)',
          goldSoft: 'var(--brand-goldSoft, #E6D7B3)',
          cream: 'var(--brand-cream, #F6F0E5)',
          mist: 'var(--brand-mist, #8FA49F)',
        },
        // The reading palette from src/styles/tokens.css, so a page can name the
        // surface and the type it sits on instead of reaching for a dark utility.
        ink: {
          DEFAULT: 'var(--ink, #12211c)',
          soft: 'var(--ink-soft, #4c5b54)',
          faint: 'var(--ink-faint, #5f6d65)',
        },
        paper: {
          DEFAULT: 'var(--paper, #fbf7ef)',
          raised: 'var(--paper-raised, #ffffff)',
          sunk: 'var(--paper-sunk, #f3ecdd)',
        },
        line: {
          DEFAULT: 'var(--line, rgba(14,75,69,0.14))',
          strong: 'var(--line-strong, rgba(14,75,69,0.24))',
        },
        warn: 'var(--warn, #8a4b12)',
      },
      fontFamily: {
        arabic: [
          '"Noto Naskh Arabic"',
          '"Noto Sans Arabic"',
          'Arial',
          'Tahoma',
          'sans-serif',
        ],
      },
      boxShadow: {
        glow: '0 10px 30px rgba(199,168,107,0.2)',
      },
    },
  },
  plugins: [typography, animate],
};

export default config;
