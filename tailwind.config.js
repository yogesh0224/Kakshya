/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F4F7FB',
        surface: '#FFFFFF',
        subtle: '#F8FAFD',
        ink: '#0D1730',
        muted: '#667085',
        line: {
          DEFAULT: '#DDE4EE',
          strong: '#C9D3E1',
        },
        brand: {
          DEFAULT: '#155EEF',
          soft: '#EEF4FF',
          strong: '#004EEB',
        },
        success: {
          DEFAULT: '#12B76A',
          soft: '#ECFDF3',
          strong: '#039855',
        },
        danger: {
          DEFAULT: '#F04438',
          soft: '#FEF3F2',
          strong: '#D92D20',
        },
        attention: {
          DEFAULT: '#F59E0B',
          soft: '#FFFAEB',
          strong: '#DC6803',
        },
        secondary: {
          DEFAULT: '#7A5AF8',
          soft: '#F4F3FF',
        },
        'live-chrome': '#101828',
      },
      boxShadow: {
        panel: '0 8px 26px rgba(18, 38, 63, 0.045)',
        app: '0 14px 44px rgba(18, 38, 63, 0.07)',
        start: '0 5px 14px rgba(18, 183, 106, 0.18)',
      },
      borderRadius: {
        control: '9px',
        row: '11px',
        panel: '14px',
      },
      fontFamily: {
        sans: [
          'Manrope',
          'Noto Sans Devanagari',
          'ui-sans-serif',
          'system-ui',
          'sans-serif',
        ],
        devanagari: ['Noto Sans Devanagari', 'Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
}
