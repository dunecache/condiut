/**
 * Theme tokens and glyph vocabulary (TUI reference §2–§3).
 *
 * There is a single accent and colour is never the only signal. `NO_COLOR` removes every colour,
 * `CONDUIT_ASCII` switches every glyph to its ASCII counterpart, and `theme: 'light'` selects the
 * second token set. `theme` and `glyphs` are resolved once from the environment for components;
 * `resolveTheme` is the pure form used by tests and by callers that need an explicit mode.
 */

export interface ThemeTokens {
  bg: string | undefined;
  surface: string | undefined;
  elevated: string | undefined;
  border: string | undefined;
  text: string | undefined;
  muted: string | undefined;
  faint: string | undefined;
  accent: string | undefined;
  warn: string | undefined;
  error: string | undefined;
  add: string | undefined;
  del: string | undefined;
  info: string | undefined;
  /** Backwards-compatible aliases used by existing components. */
  warning: string | undefined;
  danger: string | undefined;
}

export interface GlyphSet {
  user: string;
  assistant: string;
  collapsed: string;
  expanded: string;
  spinner: readonly string[];
  success: string;
  failure: string;
  approval: string;
  cancelled: string;
  child: string;
  cursor: string;
  bullet: string;
  pending: string;
}

const DARK: ThemeTokens = {
  bg: undefined, // never paint the background — let the terminal's own theme through
  surface: undefined,
  elevated: undefined,
  border: '#4F554A',
  text: '#D8DCCF',
  muted: '#7F8677',
  faint: '#4F554A',
  accent: '#9DBF7A',
  warn: '#D9B26F',
  error: '#D07A6E',
  add: '#9DBF7A',
  del: '#D07A6E',
  info: '#9DBF7A',
  warning: '#D9B26F',
  danger: '#D07A6E',
};

const LIGHT: ThemeTokens = {
  ...DARK,
  border: '#9A9E8D',
  text: '#242820',
  muted: '#5E6656',
  faint: '#8C9480',
  accent: '#4B6B2F',
  warn: '#8A5B12',
  error: '#A4372A',
  add: '#4B6B2F',
  del: '#A4372A',
  info: '#4B6B2F',
  warning: '#8A5B12',
  danger: '#A4372A',
};

const UNICODE: GlyphSet = {
  user: '›',
  assistant: '●',
  collapsed: '▸',
  expanded: '▾',
  spinner: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'],
  success: '✓',
  failure: '✗',
  approval: '◆',
  cancelled: '⊘',
  child: '└',
  cursor: '▍',
  bullet: '·',
  pending: '·',
};

const ASCII: GlyphSet = {
  user: '>',
  assistant: '*',
  collapsed: '+',
  expanded: '-',
  spinner: ['|', '/', '-', '\\'],
  success: 'ok',
  failure: 'x',
  approval: '!',
  cancelled: '--',
  child: '\\_',
  cursor: '_',
  bullet: '.',
  pending: '.',
};

export interface ThemeOptions {
  noColor?: boolean;
  light?: boolean;
  ascii?: boolean;
}

/** Pure theme resolution; `NO_COLOR` wins over every palette choice. */
export function resolveTheme(options: ThemeOptions = {}): {
  tokens: ThemeTokens;
  glyphs: GlyphSet;
} {
  const base = options.light === true ? LIGHT : DARK;
  const tokens: ThemeTokens =
    options.noColor === true
      ? (Object.fromEntries(
          Object.keys(base).map((key) => [key, undefined]),
        ) as unknown as ThemeTokens)
      : { ...base };
  return { tokens, glyphs: options.ascii === true ? ASCII : UNICODE };
}

const env = (name: string): boolean => {
  const value = process.env[name];
  return value !== undefined && value !== '' && value !== '0' && value !== 'false';
};

/** Environment-resolved defaults. Light terminals opt in via `CONDUIT_THEME=light`. */
export const { tokens: theme, glyphs } = resolveTheme({
  noColor: env('NO_COLOR'),
  light: process.env['CONDUIT_THEME'] === 'light',
  ascii: env('CONDUIT_ASCII'),
});

/** Resolve glyphs for an explicit ASCII mode without touching the environment. */
export function glyphSet(ascii: boolean): GlyphSet {
  return ascii ? ASCII : UNICODE;
}

export type ThemeColor = keyof ThemeTokens;
