import {
  COMMANDS,
  assertNoShortcutConflicts,
  type CommandContext,
  type CommandDef,
} from './registry.js';

assertNoShortcutConflicts();

export type KeyMatch = {
  ctrl?: boolean;
  shift?: boolean;
  input: string;
  tab?: boolean;
  escape?: boolean;
  pageUp?: boolean;
  pageDown?: boolean;
  end?: boolean;
};

/** Match a raw key event to the single shared registry. `esc` is handled by the app's focus chain. */
export function matchKey(
  match: KeyMatch,
  commands: readonly CommandDef[] = COMMANDS,
): CommandDef | undefined {
  return commands.find((command) => {
    if (command.key === undefined || command.key.includes(' ')) return false;
    if (command.key.startsWith('ctrl+'))
      return match.ctrl === true && match.input === command.key.slice(5);
    if (command.key === 'shift+tab') return match.tab === true && match.shift === true;
    if (command.key === 'tab') return match.tab === true && match.shift !== true;
    if (command.key === 'pgup') return match.pageUp === true;
    if (command.key === 'pgdn') return match.pageDown === true;
    if (command.key === 'end') return match.end === true;
    return match.ctrl !== true && match.input === command.key;
  });
}

export function keyTable(
  commands: readonly CommandDef[] = COMMANDS,
): Array<{ key: string; label: string }> {
  return commands
    .filter((command) => command.key !== undefined)
    .map((command) => ({
      key: command.key as string,
      label: command.label,
    }));
}

export type { CommandContext, CommandDef };
