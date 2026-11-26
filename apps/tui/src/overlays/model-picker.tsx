import { useState } from 'react';
import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiStore } from '../store/store.js';
import { theme } from '../theme/tokens.js';

export function ModelPicker({
  state,
  store,
}: {
  state: import('../store/state.js').TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const connections = (state.data['connections'] ?? []) as Array<{
    id: string;
    name: string;
    modelIds?: string[];
  }>;
  const [index, setIndex] = useState(0);
  const connection = connections[index];
  useInput((input, key) => {
    if (key.escape) {
      store.setOverlay(null);
      return;
    }
    if (key.downArrow || input === 'j') setIndex((i) => Math.min(i + 1, connections.length - 1));
    if (key.upArrow || input === 'k') setIndex((i) => Math.max(i - 1, 0));
    if (key.return && connection !== undefined) {
      store.selectConnection(connection.id, connection.modelIds?.[0]);
      store.setOverlay(null);
    }
  });
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1}>
      <Text bold>Connection → model</Text>
      {connections.length === 0 ? (
        <Text color={theme.muted}>No connections configured.</Text>
      ) : null}
      {connections.map((item, i) => (
        <Text key={item.id} color={i === index ? theme.accent : theme.muted}>
          {`${i === index ? '> ' : '  '}${item.name} · ${(item.modelIds ?? []).join(', ') || 'no models'}`}
        </Text>
      ))}
    </Box>
  );
}
