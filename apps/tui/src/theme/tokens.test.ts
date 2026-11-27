import { describe, expect, it } from 'vitest';
import { glyphSet, resolveTheme } from './tokens.js';

describe('theme resolution', () => {
  it('uses one accent and distinct warning/error semantic tokens', () => {
    const { tokens } = resolveTheme();
    expect(tokens.accent).toBe('#9DBF7A');
    expect(tokens.warn).not.toBe(tokens.error);
    expect(tokens.bg).toBeUndefined();
  });

  it('removes every colour under NO_COLOR', () => {
    const { tokens } = resolveTheme({ noColor: true });
    expect(Object.values(tokens).every((value) => value === undefined)).toBe(true);
  });

  it('provides a light token set', () => {
    expect(resolveTheme({ light: true }).tokens.text).not.toBe(resolveTheme().tokens.text);
  });

  it('switches every glyph to ASCII on request', () => {
    const unicode = glyphSet(false);
    const ascii = glyphSet(true);
    expect(unicode.user).toBe('›');
    expect(ascii.user).toBe('>');
    expect(ascii.assistant).toBe('*');
    expect(ascii.success).toBe('ok');
    expect(ascii.failure).toBe('x');
    expect(ascii.approval).toBe('!');
    expect(ascii.cancelled).toBe('--');
    expect(ascii.child).toBe('\\_');
    expect(ascii.spinner.every((frame) => /^[|/\\-]$/.test(frame))).toBe(true);
  });
});
