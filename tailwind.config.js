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
      fontSize: {
        micro: ['var(--ui-text-micro)', { lineHeight: 'var(--ui-line-micro)' }],
        caption: ['var(--ui-text-caption)', { lineHeight: 'var(--ui-line-caption)' }],
        label: ['var(--ui-text-label)', { lineHeight: 'var(--ui-line-label)' }],
        body: ['var(--ui-text-body)', { lineHeight: 'var(--ui-line-body)' }],
        'body-lg': ['var(--ui-text-body-lg)', { lineHeight: 'var(--ui-line-body-lg)' }],
        panel: ['var(--ui-text-panel)', { lineHeight: '1.4' }],
        section: ['var(--ui-text-section)', { lineHeight: '1.35' }],
        page: ['var(--ui-text-page)', { lineHeight: '1.22' }],
      },
      maxWidth: {
        reading: 'var(--ui-container-reading)',
        standard: 'var(--ui-container-standard)',
        wide: 'var(--ui-container-wide)',
        workspace: 'var(--ui-container-workspace)',
      },
      minHeight: {
        'control-sm': 'var(--ui-control-sm)',
        control: 'var(--ui-control-md)',
        'control-lg': 'var(--ui-control-lg)',
      },
    },
  },
  plugins: [],
}
