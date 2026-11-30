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
        sans: ['"Inter"', '"DM Sans"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        display: ['"Fraunces"', 'Georgia', 'serif'],
        heading: ['"Fraunces"', '"DM Sans"', 'Georgia', 'serif'],
        brand: ['"Cinzel"', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        control: '12px',
        card: '18px',
      },
      boxShadow: {
        card: '0 2px 8px rgba(0, 0, 0, 0.05)',
        soft: '0 6px 20px rgba(15, 61, 54, 0.06)',
      },
      colors: {
        muumoria: {
          forest: '#0F3D36',
          forestDark: '#0B2F2A',
          cream: '#FAF6EF',
          warm: '#FFFDF9',
          neutral: '#FAF6EF',
          banner: '#EFE7D6',
          tableHead: '#F1EADB',
          border: '#E8E0D0',
          terracotta: '#C8602F',
          terracottaHover: '#B15226',
          pastel: '#C5D9A3',
          sageBg: '#C9DDA8',
          sageText: '#2F5D3A',
          ink: '#173B33',
          muted: '#6B7A74',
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
