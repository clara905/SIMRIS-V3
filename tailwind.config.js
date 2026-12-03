/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: [
    './index.html',
    './src/**/*.{ts,tsx,js,jsx}',
  ],
  theme: {
    extend: {
      colors: {
        background: '#F6F6F8',
        card: {
          DEFAULT: '#FFFFFF',
          foreground: '#1F2937',
        },
        primary: {
          DEFAULT: '#7A0C12',
          hover: '#5C080D',
          soft: '#FDF2F3',
          foreground: '#FFFFFF',
        },
        accent: {
          DEFAULT: '#C59B27',
          hover: '#A9831F',
          soft: '#FCF8E8',
          border: '#E5C96B',
          foreground: '#1F2937',
        },
        heatmap: {
          green: '#16A34A',
          yellow: '#EAB308',
          orange: '#F97316',
          red: '#DC2626',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'sans-serif'],
      },
      boxShadow: {
        'xs': '0 1px 2px 0 rgba(0, 0, 0, 0.04)',
      },
      borderRadius: {
        'xl': '0.75rem',
      },
    },
  },
  plugins: [],
}
