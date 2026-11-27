import type * as React from 'react';
import { Box, Text } from 'ink';
import { COMMANDS } from '../commands/registry.js';
import type { TuiState } from '../store/state.js';
import { theme } from '../theme/tokens.js';

/** Help is generated from the registry; the current context sorts first. */
export function Help({ state }: { state?: TuiState }): React.JSX.Element {
  const rank = (id: string): number =>
    state === undefined ? 0 : id === state.screen ? 2 : id === 'chat' ? 1 : 0;
  const commands = [...COMMANDS].sort((a, b) => rank(b.id) - rank(a.id));
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1}>
      <Text bold>Shortcuts</Text>
      {commands.slice(0, 10).map((command) => (
        <Text key={command.id}>{`${(command.key ?? '').padEnd(10)} ${command.label}`}</Text>
      ))}
      <Text
        color={theme.muted}
      >{`${commands.length > 10 ? `… ${commands.length - 10} more · ` : ''}esc closes`}</Text>
    </Box>
  );
}
