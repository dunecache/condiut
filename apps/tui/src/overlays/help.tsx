import type * as React from 'react';
import { Box, Text } from 'ink';
import { keyTable } from '../commands/keymap.js';
import { theme } from '../theme/tokens.js';

export function Help(): React.JSX.Element {
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1}>
      <Text bold>Shortcuts</Text>
      {keyTable().map(({ key, label }) => (
        <Text key={key}>{`${key.padEnd(10)} ${label}`}</Text>
      ))}
      <Text color={theme.muted}>esc closes</Text>
    </Box>
  );
}
