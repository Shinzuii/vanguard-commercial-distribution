/** Every colour is a semantic token (CSS variable defined in src/index.css) so light/dark switch as a whole. */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: v('bg'),
        alt: v('alt'),
        surface: v('surface'),
        elevated: v('elevated'),
        fg: v('fg'),
        muted: v('muted'),
        line: v('line'),
        primary: v('primary'),
        'primary-hover': v('primary-hover'),
        'primary-soft': v('primary-soft'),
        'on-primary': v('on-primary'),
        success: v('success'),
        warning: v('warning'),
        danger: v('danger'),
        info: v('info'),
        'success-soft': v('success-soft'),
        'warning-soft': v('warning-soft'),
        'danger-soft': v('danger-soft'),
        'info-soft': v('info-soft'),
        'line-strong': v('line-strong'),
        signal: v('signal'),
        'signal-soft': v('signal-soft'),
        rail: v('rail'),
        'rail-fg': v('rail-fg'),
        'rail-muted': v('rail-muted'),
        'rail-line': v('rail-line'),
        'rail-accent': v('rail-accent'),
      },
      borderRadius: { card: 'var(--radius-card)', ctl: 'var(--radius-ctl)' },
      boxShadow: { card: 'var(--shadow-card)', pop: 'var(--shadow-pop)', glow: 'var(--shadow-glow)' },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['Archivo', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
