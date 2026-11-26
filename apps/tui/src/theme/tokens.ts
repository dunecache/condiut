/** Restrained terminal palette — matcha accent, semantic colors only (design §11). */
export const theme = {
  bg: '#17191A',
  surface: '#222725',
  elevated: '#303832',
  border: '#383D3A',
  text: '#E8E9E5',
  muted: '#A5AAA6',
  accent: '#9BB99B',
  warning: '#D6AD70',
  danger: '#D97A6A',
  info: '#7FB8C4',
} as const;

export type ThemeColor = keyof typeof theme;
