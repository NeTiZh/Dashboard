/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // 🎨 THÈME DARK PREMIUM - Nouvelles couleurs
        'app-bg': '#0B0E14',
        'card-bg': '#151921',
        'sidebar-bg': '#0D1117',
        'header-bg': '#0B0E14',
        'border-default': '#2D333B',
        'border-hover': '#3D434B',
        'text-primary': '#FFFFFF',
        'text-secondary': '#8B949E',
        'text-muted': '#6E7681',
        'accent': '#3B82F6',
        'accent-hover': '#2563EB',
        
        // Ancienne palette Holden (pour compatibilité temporaire)
        'holden': {
          'dark': '#151921',
          'darker': '#0B0E14',
          'light': '#2D333B',
          'accent': '#3B82F6',
        },
        
        // Nouvelles couleurs V2
        'v2': {
          'dark': '#0B0E14',
          'card': '#151921',
          'border': '#2D333B',
          'border-hover': '#3D434B',
        },
      },
      animation: {
        'spin-slow': 'spin 3s linear infinite',
        'shimmer-hover': 'shimmer-hover 1.5s ease-in-out',
        'shimmer-permanent': 'shimmer-permanent 3s linear infinite',
        'glow-pulse': 'glow-pulse 2s ease-in-out infinite',
        'fade-in': 'fadeIn 0.3s ease-out',
      },
      keyframes: {
        'shimmer-hover': {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
        'shimmer-permanent': {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
        'glow-pulse': {
          '0%, 100%': { opacity: '0.6', transform: 'scale(1)' },
          '50%': { opacity: '1', transform: 'scale(1.05)' },
        },
        'fadeIn': {
          'from': { opacity: '0', transform: 'translateY(10px)' },
          'to': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
}

