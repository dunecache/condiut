import type * as React from 'react';
import { Box, Text } from 'ink';
import type { TuiState } from '../store/state.js';

const label = (row: unknown): string => {
  if (typeof row !== 'object' || row === null) return String(row);
  const record = row as Record<string, unknown>;
  const name = record['name'] ?? record['objective'] ?? record['path'] ?? record['id'];
  return String(name ?? JSON.stringify(row));
};

/** Shared renderer for management screens; primary mutations are dispatched through the API. */
export function ManagementScreen({
  screen,
  state,
}: {
  screen: string;
  state: TuiState;
}): React.JSX.Element {
  const rows = state.data[screen] ?? [];
  return (
    <Box flexDirection="column">
      <Text bold>{screen.charAt(0).toUpperCase() + screen.slice(1)}</Text>
      {rows.length === 0 ? <Text dimColor>No entries</Text> : null}
      {rows.map((row, index) => (
        <Text key={`${screen}-${index}`}>- {label(row)}</Text>
      ))}
      <Text dimColor>[enter] open · [n] new · [ctrl+p] commands</Text>
    </Box>
  );
}
