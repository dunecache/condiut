import { memo } from 'react';
import type * as React from 'react';
import { Box, Text } from 'ink';
import type { ChatRow } from '../store/state.js';
import { theme } from '../theme/tokens.js';
import { ToolCard } from './tool-card.js';

const Row = memo(function Row({
  row,
  expanded,
}: {
  row: ChatRow;
  expanded: boolean;
}): React.JSX.Element {
  if (row.kind === 'tool') return <ToolCard row={row} expanded={expanded} />;
  if (row.kind === 'approval') return <Box />; // rendered by ApprovalPrompt in flow
  if (row.kind === 'error') return <Text color={theme.danger}>{`✘ ${row.text}`}</Text>;
  if (row.kind === 'child') {
    return <Text color={theme.info}>{`⤷ ${row.text} ${row.status ?? ''}`}</Text>;
  }
  const color = row.kind === 'user' ? theme.info : theme.text;
  const label = row.kind === 'user' ? 'YOU' : 'ASSISTANT';
  return (
    <Box flexDirection="column" marginBottom={1}>
      <Text color={theme.muted}>{`${label}  ${row.id.slice(0, 8)}`}</Text>
      <Text color={color}>{row.text || '▍'}</Text>
    </Box>
  );
});

/** Memoized row list: a streaming delta only re-renders its own row. */
export function Transcript({
  rows,
  expandedId,
}: {
  rows: ChatRow[];
  expandedId?: string;
}): React.JSX.Element {
  if (rows.length === 0) {
    return <Text color={theme.muted}>No conversation yet. Press i to send a prompt.</Text>;
  }
  return (
    <Box flexDirection="column" flexGrow={1}>
      {rows.map((row) => (
        <Row key={row.id} row={row} expanded={row.id === expandedId} />
      ))}
    </Box>
  );
}
