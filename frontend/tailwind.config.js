/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: { extend: { colors: { brand: { 50: '#fff7ed', 100: '#ffedd5', 500: '#c97a18', 600: '#b06a12', 700: '#8f550e' } } } },
  plugins: [],
}
