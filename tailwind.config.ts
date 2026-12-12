import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        card: 'var(--card)',
        'card-foreground': 'var(--card-foreground)',
        primary: {
          DEFAULT: '#5D9CEC',
          50: '#F0F4FD',
          100: '#E5EFF5',
          200: '#CBD8F0',
          300: '#9CB4E5',
          400: '#6D9BE8',
          500: '#5D9CEC',
          600: '#3A7BD6',
          700: '#2A65C0',
          800: '#1E51AA',
          900: '#164294',
          950: '#0D2D7F',
        },
        secondary: {
          DEFAULT: '#6D7B9D',
          50: '#F3F4F6',
          100: '#E5E7EB',
          200: '#D1D5DB',
          300: '#9CA3AF',
          400: '#787C7F',
          500: '#6D7B9D',
          600: '#5A6B8C',
          700: '#475776',
          800: '#354361',
          900: '#223048',
        },
        accent: {
          DEFAULT: '#A1724B',
          50: '#FFF4ED',
          100: '#FFE8DC',
          200: '#FFD8C8',
          300: '#FFC8B5',
          400: '#FFB8A1',
          500: '#A1724B',
          600: '#825A41',
          700: '#634635',
          800: '#443228',
          900: '#251F1C',
        },
        muted: {
          DEFAULT: '#8E9AB4',
          50: '#F8FAFC',
          100: '#F1F5F9',
          200: '#E2E8F0',
          300: '#CBD5E1',
          400: '#94A3B8',
          500: '#8E9AB4',
          600: '#6B7795',
          700: '#586586',
          800: '#455373',
          900: '#324060',
        },
        border: {
          DEFAULT: 'var(--border)',
          light: '#D0C6A8',
          dark: '#263854',
        },
        'primary-foreground': 'var(--primary-foreground)',
        'secondary-foreground': 'var(--secondary-foreground)',
        'accent-foreground': 'var(--accent-foreground)',
        'muted-foreground': 'var(--muted-foreground)',
        destructive: {
          DEFAULT: '#C0392B',
          400: '#E0604F',
          500: '#C0392B',
          600: '#A93226',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'Noto Sans', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Mono', 'Consolas', 'monospace'],
      },
      animation: {
        'fade-in': 'fadeIn 0.3s ease-out forwards',
        'slide-up': 'slideUp 0.4s ease-out forwards',
        'pulse-soft': 'pulseSoft 2s ease-in-out infinite',
        'spin-slow': 'spin 3s linear infinite',
        'glow-pulse': 'glowPulse 2s ease-in-out infinite',
        'badge-shine': 'badgeShine 3s ease-in-out infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(20px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        pulseSoft: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.5' },
        },
        spin: {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        },
        glowPulse: {
          '0%, 100%': { boxShadow: '0 0 20px rgba(93, 156, 236, 0.4)' },
          '50%': { boxShadow: '0 0 30px rgba(93, 156, 236, 0.6)' },
        },
        badgeShine: {
          '0%, 100%': { opacity: '0.5' },
          '50%': { opacity: '1' },
        },
      },
    },
  },
  plugins: [],
};

export default config;