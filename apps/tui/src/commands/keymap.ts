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
};

/** Match a raw key event to the single shared registry. */
export function matchKey(
  match: KeyMatch,
  commands: readonly CommandDef[] = COMMANDS,
): CommandDef | undefined {
  return commands.find((command) => {
    if (command.key === undefined || command.key.includes(' ')) return false;
    if (command.key === 'ctrl+p') return match.ctrl === true && match.input === 'p';
    if (command.key === 'ctrl+b') return match.ctrl === true && match.input === 'b';
    if (command.key === 'shift+tab') return match.tab === true && match.shift === true;
    if (command.key === 'tab') return match.tab === true && match.shift !== true;
    if (command.key === 'esc') return match.escape === true || match.input === '\u001b';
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
