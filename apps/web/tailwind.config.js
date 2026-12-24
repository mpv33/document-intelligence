/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        serif: ['"Lora"', 'ui-serif', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        ink: {
          DEFAULT: '#1f2937',
          strong: '#111827',
          muted: '#4b5563',
          faint: '#6b7280',
          ghost: '#9ca3af',
        },
        surface: {
          DEFAULT: '#ffffff',
          soft: '#f3f5f8',
          sidebar: '#eef1f6',
          hover: '#e5e9f0',
          line: '#d1d5db',
        },
        brand: {
          DEFAULT: '#2563eb',
          hover: '#1d4ed8',
          soft: '#dbeafe',
        },
        notion: {
          gray: { bg: '#e5e7eb', fg: '#374151' },
          brown: { bg: '#f3e8e2', fg: '#854d0e' },
          orange: { bg: '#ffedd5', fg: '#c2410c' },
          yellow: { bg: '#fef3c7', fg: '#a16207' },
          green: { bg: '#dcfce7', fg: '#15803d' },
          blue: { bg: '#dbeafe', fg: '#1d4ed8' },
          purple: { bg: '#f3e8ff', fg: '#7e22ce' },
          pink: { bg: '#fce7f3', fg: '#be185d' },
          red: { bg: '#fee2e2', fg: '#b91c1c' },
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 15, 15, 0.04), 0 4px 16px rgba(15, 15, 15, 0.04)',
        window:
          'rgba(15, 15, 15, 0.05) 0 0 0 1px, rgba(15, 15, 15, 0.08) 0 3px 6px, rgba(15, 15, 15, 0.12) 0 12px 32px',
      },
      letterSpacing: {
        tightest: '-0.035em',
      },
    },
  },
  plugins: [],
};
