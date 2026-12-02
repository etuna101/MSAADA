import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--surface)',
        'surface-muted': 'var(--surface-muted)',
        ink: 'var(--text)',
        muted: 'var(--muted)',
        primary: {
          DEFAULT: 'var(--primary)',
          hover: 'var(--primary-hover)',
          soft: 'var(--active-bg)',
        },
        border: 'var(--border)',
        waiting: {
          fg: 'var(--waiting-fg)',
          bg: 'var(--waiting-bg)',
        },
        active: {
          fg: 'var(--active-fg)',
          bg: 'var(--active-bg)',
        },
        priority: {
          fg: 'var(--priority-fg)',
          bg: 'var(--priority-bg)',
        },
      },
    },
  },
  plugins: [],
};

export default config;
