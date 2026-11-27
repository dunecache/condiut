/* eslint-disable no-control-regex -- untrusted output must be matched before it reaches the terminal */
/**
 * Terminal text hygiene and display-cell measurement.
 *
 * All model, tool, browser and diff text is untrusted. It is stripped here before it ever reaches
 * a row, so escape sequences cannot repaint, ring the bell, move the cursor or rewrite the screen.
 * Ink measures strings by display cells, so wrapping/truncating must count cells rather than code
 * units — CJK and emoji occupy two cells, combining marks none.
 */

const OSC = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const CSI = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const ESCAPE = /\x1b(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const BIDI = /[\u202A-\u202E\u2066-\u2069]/g;

/** Remove ANSI/OSC/control/bidi sequences while preserving newlines and tabs. */
export function stripControl(input: string): string {
  return input
    .replace(OSC, '')
    .replace(CSI, '')
    .replace(ESCAPE, '')
    .replace(BIDI, '')
    .replace(CONTROL, '');
}

function graphemes(input: string): string[] {
  const Segmenter = (
    Intl as typeof Intl & {
      Segmenter?: new (
        locales?: string | string[],
        options?: { granularity: 'grapheme' },
      ) => { segment(input: string): Iterable<{ segment: string }> };
    }
  ).Segmenter;
  if (Segmenter === undefined) return Array.from(input);
  const segmenter = new Segmenter(undefined, { granularity: 'grapheme' });
  return Array.from(segmenter.segment(input), (part) => part.segment);
}

/** East Asian wide/fullwidth blocks and common emoji planes occupy two display cells. */
function isWide(codePoint: number): boolean {
  return (
    (codePoint >= 0x1100 && codePoint <= 0x115f) ||
    codePoint === 0x2329 ||
    codePoint === 0x232a ||
    (codePoint >= 0x2e80 && codePoint <= 0xa4cf && codePoint !== 0x303f) ||
    (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
    (codePoint >= 0xfe10 && codePoint <= 0xfe19) ||
    (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
    (codePoint >= 0xff00 && codePoint <= 0xff60) ||
    (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
    (codePoint >= 0x1f300 && codePoint <= 0x1faff) ||
    (codePoint >= 0x20000 && codePoint <= 0x3fffd)
  );
}

function isZeroWidth(codePoint: number): boolean {
  return (
    codePoint === 0x200d ||
    (codePoint >= 0x300 && codePoint <= 0x36f) ||
    (codePoint >= 0x1ab0 && codePoint <= 0x1aff) ||
    (codePoint >= 0xfe00 && codePoint <= 0xfe0f) ||
    codePoint === 0xfeff
  );
}

/** Width in terminal cells of a single grapheme cluster. */
export function clusterWidth(cluster: string): number {
  const points = Array.from(cluster);
  if (points.some((char) => char === '\u200d')) return 2; // emoji ZWJ sequence
  const first = points.find((char) => !isZeroWidth(char.codePointAt(0) ?? 0));
  if (first === undefined) return 0;
  return isWide(first.codePointAt(0) ?? 0) ? 2 : 1;
}

/** Display width in cells (not UTF-16 code units) after removing unsafe sequences. */
export function displayWidth(input: string): number {
  const clean = stripControl(input);
  return clean.split('\n').reduce((max, line) => {
    const width = graphemes(line).reduce((sum, cluster) => sum + clusterWidth(cluster), 0);
    return Math.max(max, width);
  }, 0);
}

/** Keep the filename visible: drop cells from the middle, never from the tail. */
export function truncatePath(path: string, maxWidth: number, ascii = false): string {
  const clean = stripControl(path);
  if (displayWidth(clean) <= maxWidth) return clean;
  const marker = ascii ? '...' : '…';
  const parts = clean.split('/');
  const filename = parts[parts.length - 1] ?? clean;
  const tail = `/${filename}`;
  if (displayWidth(tail) + marker.length <= maxWidth) {
    const dirs = parts.slice(0, -1).join('/');
    const budget = maxWidth - displayWidth(tail) - marker.length;
    const head = graphemes(dirs).slice(0, Math.max(0, budget)).join('');
    const boundary = head.lastIndexOf('/');
    const kept = boundary > 0 ? head.slice(0, boundary) : head;
    return `${kept}${marker}${tail}`;
  }
  return truncateCells(clean, maxWidth, ascii);
}

/** Truncate to a cell budget, appending an ellipsis when anything was dropped. */
export function truncateCells(input: string, maxWidth: number, ascii = false): string {
  const clean = stripControl(input);
  const parts = graphemes(clean);
  let width = 0;
  let count = 0;
  for (const part of parts) {
    const next = width + clusterWidth(part);
    if (next > maxWidth) break;
    width = next;
    count += 1;
  }
  const kept = parts.slice(0, count).join('');
  if (count === parts.length) return kept;
  const marker = ascii ? '...' : '…';
  return `${kept.slice(0, Math.max(0, kept.length - marker.length))}${marker}`;
}

/** Word-wrap prose to a cell budget, preserving explicit newlines and untrusted-text stripping. */
export function wrapCells(input: string, width: number): string[] {
  const clean = stripControl(input);
  const lines: string[] = [];
  for (const paragraph of clean.split('\n')) {
    let current = '';
    let currentWidth = 0;
    for (const word of paragraph.split(/(\s+)/)) {
      const wordWidth = displayWidth(word);
      if (currentWidth + wordWidth > width && current.trim().length > 0) {
        lines.push(current.trimEnd());
        current = word.trimStart();
        currentWidth = displayWidth(current);
      } else {
        current += word;
        currentWidth += wordWidth;
      }
    }
    lines.push(current.trimEnd());
  }
  return lines;
}

/** Right-pad to a cell width so adjacent columns line up with CJK text. */
export function padCells(input: string, width: number): string {
  const clean = stripControl(input);
  return `${clean}${' '.repeat(Math.max(0, width - displayWidth(clean)))}`;
}
