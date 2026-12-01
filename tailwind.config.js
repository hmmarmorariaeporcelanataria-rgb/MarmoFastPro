/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#111827',
        stone: { 850: '#22252b', 950: '#15171b' },
        lime: { 400: '#b8d95b', 500: '#a4c947' },
      },
      fontFamily: {
        heading: ['Manrope', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 12px 40px rgba(17, 24, 39, 0.06)',
      },
    },
  },
  plugins: [],
}
