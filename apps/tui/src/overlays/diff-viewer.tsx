import type * as React from 'react';
import { Box, Text } from 'ink';
import { theme } from '../theme/tokens.js';

export function DiffViewer({ text }: { text: string }): React.JSX.Element {
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.border}>
      <Text bold>
        DIFF <Text color={theme.muted}>esc to close</Text>
      </Text>
      {text
        .split('\n')
        .slice(0, 200)
        .map((line, index) => (
          <Text
            key={index}
            color={
              line.startsWith('+')
                ? theme.accent
                : line.startsWith('-')
                  ? theme.danger
                  : theme.muted
            }
          >
            {line}
          </Text>
        ))}
    </Box>
  );
}
