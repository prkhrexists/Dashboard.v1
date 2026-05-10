/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: '#0a0d12',
        panel: '#111620',
        border: '#1e2a3a',
        accent: '#00d4ff',
        warn: '#ff8c00',
        danger: '#ff2d2d',
        ok: '#00ff88',
        muted: '#4a5a6e',
        text: '#c8d8e8',
      },
      fontFamily: {
        mono: ['"Geist Mono"', 'monospace'],
        ui: ['"DM Sans"', 'sans-serif'],
        hud: ['"Orbitron"', 'monospace'],
      },
      boxShadow: {
        'glow-cyan': '0 0 12px rgba(0,212,255,0.4)',
        'glow-danger': '0 0 12px rgba(255,45,45,0.4)',
        panel: 'inset 0 1px 0 rgba(255,255,255,0.04)',
      },
      backgroundImage: {
        'grid-dark':
          'linear-gradient(rgba(30,42,58,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(30,42,58,0.5) 1px, transparent 1px)',
      },
      backgroundSize: {
        'grid-sm': '24px 24px',
      },
    },
  },
  plugins: [],
};
