import type * as React from 'react';
import { Box, Text } from 'ink';
import type { TuiState } from '../store/state.js';

export function Toasts({ state }: { state: TuiState }): React.JSX.Element {
  if (state.toasts.length === 0) return <Box />;
  return (
    <Box flexDirection="column" borderStyle="round" borderColor="red">
      {state.toasts.slice(-3).map((toast) => (
        <Text key={toast.id} color="red">
          {toast.message}
        </Text>
      ))}
    </Box>
  );
}
