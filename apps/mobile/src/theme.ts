/**
 * Canonical Sofiya Bangles Pink & White Theme Tokens (React Native)
 * Matches docs/design.md and apps/web/src/app/globals.css
 */
export const theme = {
  colors: {
    primary: {
      50: '#FFF0F3',
      100: '#FFD6DE',
      200: '#FFB3C2',
      300: '#FF8099',
      400: '#FF4D70',
      500: '#E8436E',
      600: '#CC3366',
      700: '#B3245A',
      800: '#991A4D',
      900: '#7A0D3C',
    },
    surface: {
      canvas: '#FFF9FB',
      bg: '#FFFFFF',
      blush: '#FFF0F3',
      card: '#FFFFFF',
      muted: '#FDF2F5',
    },
    text: {
      primary: '#2D1420',
      secondary: '#634452',
      muted: '#8B6D7A',
      inverse: '#FFFFFF',
      price: '#C25B3E',
    },
    border: {
      subtle: '#F5D8E0',
      default: '#F0C4D0',
      strong: '#E39FB2',
    },
    accent: {
      gold: '#D4AF37',
      sapphire: '#2563EB',
    },
    status: {
      successBg: '#ECFDF5',
      successText: '#047857',
      dangerBg: '#FEF2F2',
      dangerText: '#B91C1C',
      dangerBorder: '#FECACA',
    },
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
    touchTarget: 44,
  },
  radii: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    pill: 999,
  },
} as const;
