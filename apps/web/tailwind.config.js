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
          DEFAULT: '#37352f',
          strong: '#191919',
          muted: '#787774',
          faint: '#9b9a97',
          ghost: '#c3c2c1',
        },
        surface: {
          DEFAULT: '#ffffff',
          soft: '#fbfbfa',
          sidebar: '#f7f7f5',
          hover: '#efefed',
          line: '#e9e9e7',
        },
        brand: {
          DEFAULT: '#2383e2',
          hover: '#0077d4',
          soft: '#e7f3f8',
        },
        notion: {
          gray: { bg: '#f1f1ef', fg: '#787774' },
          brown: { bg: '#f4eeee', fg: '#9f6b53' },
          orange: { bg: '#fbecdd', fg: '#d9730d' },
          yellow: { bg: '#fbf3db', fg: '#cb912f' },
          green: { bg: '#edf3ec', fg: '#448361' },
          blue: { bg: '#e7f3f8', fg: '#337ea9' },
          purple: { bg: '#f6f3f9', fg: '#9065b0' },
          pink: { bg: '#faf1f5', fg: '#c14c8a' },
          red: { bg: '#fdebec', fg: '#d44c47' },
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
