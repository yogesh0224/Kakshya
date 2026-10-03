/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#121A23',
        muted: '#667085',
        canvas: '#F7F9FC',
        line: '#E7EAF0',
        primary: {
          50: '#EEF6FF',
          100: '#D9EBFF',
          500: '#2583FF',
          600: '#1268E8',
          700: '#0D51BB'
        },
        green: {
          50: '#ECFDF3',
          500: '#22C55E',
          600: '#16A34A',
          700: '#15803D'
        },
        red: {
          50: '#FFF1F2',
          500: '#F43F5E',
          600: '#E11D48'
        },
        amber: {
          50: '#FFF8E6',
          500: '#F5A524',
          600: '#D88911'
        }
      },
      boxShadow: {
        panel: '0 1px 2px rgba(16, 24, 40, 0.04), 0 8px 24px rgba(16, 24, 40, 0.05)',
        floating: '0 14px 35px rgba(18, 104, 232, 0.16)'
      },
      borderRadius: {
        '2xl': '20px'
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif']
      }
    },
  },
  plugins: [],
}
