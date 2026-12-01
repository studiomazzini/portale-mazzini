/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        studio: { DEFAULT: '#1a1a1a', accent: '#8a1538' }, // nero + bordeaux (torri di Bologna)
      },
    },
  },
  plugins: [],
}
