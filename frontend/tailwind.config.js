/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // ── Brand: warm caramel, tuned for AA contrast on dark surfaces ──
        brand: {
          DEFAULT: '#E9A23B',
          primary: '#E9A23B',
          hover: '#D08F2C',
          dark: '#B47A22',
          mid: '#D99633',
          main: '#E9A23B',
          light: '#F3C783',
          pale: 'rgba(233,162,59,0.14)',
          fg: '#1A1206',
        },

        // ── Neutral surface hierarchy (warm charcoal) ──
        surface: {
          0: '#0E1013',
          1: '#14171B',
          2: '#1A1E23',
          3: '#22272E',
          4: '#2C323A',
          hover: '#22272E',
        },

        // ── Text ──
        ink: {
          primary: '#F3F5F7',
          secondary: '#C2C9D2',
          muted: '#98A1AC',
          disabled: '#606A75',
        },

        // ── Borders ──
        edge: '#2A3037',
        border: '#2A3037',

        // ── Semantic status colours (light enough for text on dark,
        //    with darker `strong` fills that support white text) ──
        success: {
          DEFAULT: '#3DDC97',
          pale: 'rgba(61,220,151,0.14)',
          strong: '#1F9D6B',
        },
        danger: {
          DEFAULT: '#FF7A8A',
          pale: 'rgba(255,122,138,0.14)',
          strong: '#D92D4B',
        },
        warning: {
          DEFAULT: '#F2C14E',
          pale: 'rgba(242,193,78,0.14)',
          strong: '#B8860B',
        },
        info: {
          DEFAULT: '#6CB6FF',
          pale: 'rgba(108,182,255,0.14)',
          strong: '#1D6FB8',
        },

        // ── Legacy aliases kept so older class names keep rendering ──
        neon: {
          pink: '#FF8FA3',
          mint: '#3DDC97',
          yellow: '#F2C14E',
          orange: '#FFA36B',
        },
        accent: '#3DDC97',
        text: {
          primary: '#F3F5F7',
          secondary: '#C2C9D2',
          muted: '#98A1AC',
        },
      },
      fontFamily: {
        display: ['Space Grotesk', 'Inter', 'system-ui', 'sans-serif'],
        body: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
      borderRadius: {
        none: '0px',
        sm: '4px',
        DEFAULT: '6px',
        md: '8px',
        lg: '10px',
        xl: '12px',
        '2xl': '16px',
        '3xl': '20px',
      },
      boxShadow: {
        // Soft, modern elevation
        'soft': '0 1px 2px rgba(0,0,0,0.35), 0 1px 3px rgba(0,0,0,0.25)',
        'soft-lg': '0 8px 24px rgba(0,0,0,0.32)',
        'soft-xl': '0 12px 32px rgba(0,0,0,0.38)',
        'soft-2xl': '0 24px 60px rgba(0,0,0,0.5)',
        'card': '0 1px 2px rgba(0,0,0,0.35), 0 1px 3px rgba(0,0,0,0.25)',
        'card-hover': '0 8px 24px rgba(0,0,0,0.32)',
        'modal': '0 20px 50px rgba(0,0,0,0.55)',
        // Legacy brutalist names now resolve to soft elevation
        'brutal': '0 1px 2px rgba(0,0,0,0.35), 0 1px 3px rgba(0,0,0,0.25)',
        'brutal-mint': '0 1px 2px rgba(0,0,0,0.35), 0 1px 3px rgba(0,0,0,0.25)',
        'brutal-yellow': '0 1px 2px rgba(0,0,0,0.35), 0 1px 3px rgba(0,0,0,0.25)',
        'brutal-sm': '0 1px 2px rgba(0,0,0,0.35)',
        'brutal-pressed': 'inset 0 1px 2px rgba(0,0,0,0.4)',
        'glow-pink': '0 0 0 1px rgba(233,162,59,0.4)',
        'glow-mint': '0 0 0 1px rgba(61,220,151,0.4)',
        'glow-yellow': '0 0 0 1px rgba(242,193,78,0.4)',
      },
      ringColor: {
        DEFAULT: '#E9A23B',
      },
      animation: {
        'fade-in': 'fadeIn 0.2s ease-out',
        'slide-up': 'slideUp 0.2s ease-out',
        'slide-in-right': 'slideInRight 0.25s ease-out',
        'pulse-neon': 'pulseNeon 2.4s ease-in-out infinite',
        'blink': 'blink 1s step-end infinite',
        'shake': 'shake 0.4s ease-in-out',
        'float': 'float 3s ease-in-out infinite',
        'pulse-soft': 'pulseSoft 2s ease-in-out infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideInRight: {
          '0%': { opacity: '0', transform: 'translateX(100%)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        pulseNeon: {
          '0%, 100%': { boxShadow: '0 0 0 1px rgba(233,162,59,0.3)' },
          '50%': { boxShadow: '0 0 0 3px rgba(233,162,59,0.45)' },
        },
        blink: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0' },
        },
        shake: {
          '0%, 100%': { transform: 'translateX(0)' },
          '25%': { transform: 'translateX(-4px)' },
          '75%': { transform: 'translateX(4px)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-8px)' },
        },
        pulseSoft: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
      },
      backgroundImage: {
        'dot-grid': 'radial-gradient(circle, #2A3037 1px, transparent 1px)',
        'line-grid': 'linear-gradient(#1A1E23 1px, transparent 1px), linear-gradient(90deg, #1A1E23 1px, transparent 1px)',
      },
      backgroundSize: {
        'dot-20': '20px 20px',
        'line-40': '40px 40px',
      },
    },
  },
  plugins: [],
}
