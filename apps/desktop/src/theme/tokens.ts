/** Flat token sets; the app publishes them as CSS custom properties on its root element. */
export const tokens = {
  dark: {
    bg: '#17191A',
    surface: '#222725',
    surfaceAlt: '#2B302D',
    text: '#E8E9E5',
    muted: '#A5AAA6',
    border: '#343A36',
    accent: '#9BB99B',
    accentText: '#17191A',
    warn: '#D6AD70',
    danger: '#D98C82',
    focus: '#9BB99B',
  },
  light: {
    bg: '#F6F7F4',
    surface: '#FFFFFF',
    surfaceAlt: '#EEF1EC',
    text: '#1F2421',
    muted: '#5D6660',
    border: '#D6DCD5',
    accent: '#4F7A52',
    accentText: '#FFFFFF',
    warn: '#8A6022',
    danger: '#A43C35',
    focus: '#4F7A52',
  },
} as const;

export type ThemeName = keyof typeof tokens;
