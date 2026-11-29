/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        heading: ['"Manrope"', '"Inter"', 'sans-serif'],
        brand: ['"Cinzel"', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        muumoria: {
          forest: '#18392B',
          cream: '#F8F2DC',
          warm: '#FFFDF6',
          neutral: '#F4F3EF',
          border: '#E2DFD5',
        },
        ranch: {
          50: '#f3f7f4',
          100: '#e3ece6',
          200: '#c4d8cc',
          300: '#98baa6',
          400: '#65947a',
          500: '#3f7257',
          600: '#214C3A',
          700: '#18392B',
          800: '#132E23',
          900: '#0E241B',
          950: '#07140F',
        },
        clay: {
          50: '#FFFDF6',
          100: '#F8F2DC',
          200: '#eee2ba',
          300: '#decb8f',
          400: '#cbb063',
          500: '#b69745',
          600: '#967936',
          700: '#785e2c',
          800: '#614c27',
          900: '#4f3e22',
          950: '#2b2010',
        }
      }
    },
  },
  plugins: [],
}
