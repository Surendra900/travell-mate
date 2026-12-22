/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      screens: {
        tv: '1920px'
      },
      fontFamily: {
        display: ['"Wix Madefor Display"', '"Instrument Sans"', 'system-ui', 'sans-serif'],
        headline: ['"Wix Madefor Display"', '"Instrument Sans"', 'system-ui', 'sans-serif'],
        title: ['"Instrument Sans"', 'system-ui', 'sans-serif'],
        sans: ['"Instrument Sans"', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'system-ui', 'sans-serif'],
        body: ['"Instrument Sans"', 'system-ui', 'sans-serif'],
        label: ['"Instrument Sans"', 'system-ui', 'sans-serif'],
        mono: ['"Instrument Sans"', 'ui-monospace', 'SFMono-Regular', 'monospace']
      },
      fontSize: {
        'display-lg': ['44px', { lineHeight: '52px', letterSpacing: '-0.5px', fontWeight: '700' }],
        'display-lg-mobile': ['30px', { lineHeight: '36px', letterSpacing: '-0.25px', fontWeight: '700' }],
        'headline-lg': ['28px', { lineHeight: '34px', letterSpacing: '-0.25px', fontWeight: '700' }],
        'headline-md': ['20px', { lineHeight: '28px', letterSpacing: '-0.15px', fontWeight: '600' }],
        'title-md': ['16px', { lineHeight: '24px', letterSpacing: '0px', fontWeight: '600' }],
        'body-lg': ['16px', { lineHeight: '24px', letterSpacing: '0px', fontWeight: '400' }],
        'body-md': ['14px', { lineHeight: '20px', letterSpacing: '0px', fontWeight: '400' }],
        'label-lg': ['14px', { lineHeight: '20px', letterSpacing: '0px', fontWeight: '600' }],
        'label-md': ['12px', { lineHeight: '16px', letterSpacing: '0.25px', fontWeight: '600' }],
        'label-sm': ['12px', { lineHeight: '16px', letterSpacing: '0.5px', fontWeight: '600' }],
        'mono-md': ['14px', { lineHeight: '20px', letterSpacing: '0px', fontWeight: '500' }]
      },
      colors: {
        'light-primary': '#00652C',
        'light-on-primary': '#FFFFFF',
        'light-primary-container': '#15803D',
        'light-on-primary-container': '#FFFFFF',
        'light-secondary': '#436648',
        'light-secondary-container': '#E8F4E5',
        'light-on-secondary-container': '#14371D',
        'light-surface': '#F7FAF7',
        'light-surface-container-lowest': '#FFFFFF',
        'light-surface-container-low': '#F0F5EC',
        'light-surface-container': '#EAEFE6',
        'light-surface-container-high': '#E4EAE1',
        'light-on-surface': '#181D17',
        'light-on-surface-variant': '#3F493F',
        'light-outline': '#6F7A6E',
        'light-outline-variant': '#CBD5C9',
        'light-error': '#BA1A1A',
        'light-error-container': '#FFDAD6',
        'light-on-error-container': '#690005',
        warning: '#B45309',
        'warning-container': '#FEF3C7',
        'on-warning-container': '#78350F',
        info: '#1D4ED8',
        'info-container': '#DBEAFE',
        'on-info-container': '#1E3A8A',
        tm: {
          primary: '#00652C',
          'primary-hover': '#15803D',
          'primary-dark': '#14371D',
          'primary-soft': '#E8F4E5',
          accent: '#00652C',
          surface: '#FFFFFF',
          bg: '#F7FAF7',
          border: '#CBD5C9',
          'border-strong': '#6F7A6E',
          text: '#181D17',
          'text-secondary': '#3F493F',
          muted: '#3F493F',
          'status-green-bg': '#E8F4E5',
          'status-green-border': '#CBD5C9',
          'status-green-text': '#00652C',
          'status-amber-bg': '#FEF3C7',
          'status-amber-border': '#F6DFB1',
          'status-amber-text': '#78350F'
        }
      },
      boxShadow: {
        sm: '0 1px 2px 0 rgba(24, 29, 23, 0.05)',
        DEFAULT: '0 1px 3px 0 rgba(24, 29, 23, 0.08), 0 1px 2px -1px rgba(24, 29, 23, 0.06)',
        md: '0 4px 6px -1px rgba(24, 29, 23, 0.08), 0 2px 4px -2px rgba(24, 29, 23, 0.06)',
        lg: '0 10px 15px -3px rgba(24, 29, 23, 0.08), 0 4px 6px -4px rgba(24, 29, 23, 0.05)'
      },
      borderRadius: {
        sm: '6px',
        DEFAULT: '10px',
        md: '12px',
        lg: '16px',
        xl: '24px',
        full: '9999px'
      },
      spacing: {
        'gutter-xs': '4px',
        'gutter-sm': '8px',
        'gutter-md': '16px',
        'gutter-lg': '24px',
        'gutter-xl': '32px',
        section: '48px',
        'page-margin': '24px'
      },
      transitionDuration: {
        'state-change': '120ms',
        'surface-enter': '220ms'
      },
      transitionTimingFunction: {
        'state-change': 'ease-out',
        'surface-enter': 'cubic-bezier(0.2, 0, 0, 1)'
      }
    }
  },
  plugins: []
}
