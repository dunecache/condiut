export interface Command {
  id: string;
  label: string;
  key?: string;
  run(): void;
}

/** Shortcut registry asserts conflicts are impossible. */
export function assertNoShortcutConflicts(commands: readonly Command[]): void {
  const seen = new Map<string, string>();
  for (const command of commands) {
    if (command.key === undefined) continue;
    const existing = seen.get(command.key);
    if (existing !== undefined) {
      throw new Error(`shortcut conflict: ${command.key} used by ${existing} and ${command.id}`);
    }
    seen.set(command.key, command.id);
  }
}

/** Simple subsequence fuzzy filter over command labels. */
export function filterCommands(commands: readonly Command[], query: string): Command[] {
  const needle = query.toLowerCase();
  return commands.filter((command) => {
    const label = command.label.toLowerCase();
    let cursor = 0;
    for (const char of label) if (char === needle[cursor]) cursor += 1;
    return cursor === needle.length;
  });
}
