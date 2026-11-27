import { useState } from 'react';
import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import { COMMANDS, fuzzyFilter } from '../commands/registry.js';
import { theme } from '../theme/tokens.js';
import type { TuiStore } from '../store/store.js';

export function CommandPalette({ store }: { store: TuiStore }): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const state = store.getSnapshot();
  const recent = state.recentCommands;
  const results = fuzzyFilter(COMMANDS, query).sort(
    (a, b) => recent.indexOf(a.id) - recent.indexOf(b.id),
  );
  useInput((input, key) => {
    if (key.escape) {
      store.setOverlay(null);
      return;
    }
    if (key.backspace || key.delete) {
      setQuery(query.slice(0, -1));
      setSelected(0);
      return;
    }
    if (key.downArrow || input === 'j') {
      setSelected((index) => Math.min(index + 1, Math.max(0, results.length - 1)));
      return;
    }
    if (key.upArrow || input === 'k') {
      setSelected((index) => Math.max(index - 1, 0));
      return;
    }
    if (key.return) {
      const command = results[selected];
      if (command !== undefined && (command.available?.(state) ?? true)) {
        store.noteCommand(command.id);
        command.run({ store });
        store.setOverlay(null);
      }
      return;
    }
    if (key.tab) return;
    if (input.length === 1 && !key.ctrl) {
      setQuery(query + input);
      setSelected(0);
    }
  });
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1}>
      <Text>{`Search commands…  ${query}`}</Text>
      {results.slice(0, 10).map((command, index) => {
        const enabled = command.available?.(state) ?? true;
        return (
          <Text
            key={command.id}
            color={
              index === selected && enabled ? theme.accent : enabled ? theme.muted : theme.faint
            }
          >
            {`${index === selected ? '▸' : ' '} ${command.label}${command.key === undefined ? '' : `  ${command.key}`}${enabled ? '' : `  (${command.unavailableReason ?? 'unavailable'})`}`}
          </Text>
        );
      })}
      <Text color={theme.muted}>↑↓ navigate · ↵ select · esc close</Text>
    </Box>
  );
}
