import { describe, expect, it } from 'vitest';
import { assertNoShortcutConflicts, filterCommands } from './palette.js';

const commands = [
  { id: 'a', label: 'Approve request', key: 'a', run: () => undefined },
  { id: 'b', label: 'Open palette', key: 'ctrl+p', run: () => undefined },
];

describe('command palette', () => {
  it('filters by fuzzy subsequence', () => {
    expect(filterCommands(commands, 'appr').map((c) => c.id)).toEqual(['a']);
    expect(filterCommands(commands, 'zzz')).toEqual([]);
  });

  it('rejects shortcut conflicts', () => {
    expect(() => assertNoShortcutConflicts(commands)).not.toThrow();
    expect(() =>
      assertNoShortcutConflicts([
        ...commands,
        { id: 'dup', label: 'Duplicate', key: 'a', run: () => undefined },
      ]),
    ).toThrow(/conflict/);
  });
});
