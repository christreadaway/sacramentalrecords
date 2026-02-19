/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/client/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#f0f5ff',
          100: '#e0ebff',
          200: '#c7d9fe',
          300: '#a4bffc',
          400: '#7a9bf8',
          500: '#5a77f2',
          600: '#3d52e6',
          700: '#2f40d4',
          800: '#2a36ab',
          900: '#283487',
          950: '#1a2052',
        },
        church: {
          gold: '#D4AF37',
          maroon: '#800020',
          navy: '#1e3a5f',
          cream: '#F5F5DC',
        }
      },
    },
  },
  plugins: [],
}
