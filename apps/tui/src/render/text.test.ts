import { describe, expect, it } from 'vitest';
import {
  displayWidth,
  padCells,
  stripControl,
  truncateCells,
  truncatePath,
  wrapCells,
} from './text.js';

describe('untrusted text is inert', () => {
  it('strips CSI, OSC, escape and C0 sequences but keeps newlines', () => {
    const input = 'safe\u001b[31mred\u001b]0;title\u0007\u001b[2J\u0008\u007f\nnext';
    expect(stripControl(input)).toBe('safered\nnext');
  });

  it('strips bidirectional overrides used for spoofing paths', () => {
    expect(stripControl('\u202Eexe.dmg\u202C')).toBe('exe.dmg');
  });
});

describe('display-cell measurement', () => {
  it('counts CJK and emoji as two cells and combining marks as none', () => {
    expect(displayWidth('abc')).toBe(3);
    expect(displayWidth('漢字')).toBe(4);
    expect(displayWidth('e\u0301')).toBe(1);
    expect(displayWidth('👩‍💻')).toBe(2);
    expect(displayWidth('a\n漢')).toBe(2);
  });

  it('truncates paths in the middle so the filename survives', () => {
    expect(truncatePath('src/very/deep/nested/routes/login.ts', 20)).toBe('src/very…/login.ts');
    expect(truncatePath('login.ts', 20)).toBe('login.ts');
  });

  it('truncates cells with an ellipsis and honours ASCII mode', () => {
    expect(truncateCells('abcdef', 4)).toBe('abc…');
    expect(truncateCells('abcdef', 4, true)).toBe('a...');
  });

  it('wraps prose by display cells', () => {
    expect(wrapCells('one two three', 7)).toEqual(['one two', 'three']);
  });

  it('pads by cells, not code units', () => {
    expect(padCells('漢', 3)).toBe('漢 ');
  });
});
