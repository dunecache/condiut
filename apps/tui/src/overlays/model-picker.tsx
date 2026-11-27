import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiState } from '../store/state.js';
import type { TuiStore } from '../store/store.js';
import { glyphSet, theme } from '../theme/tokens.js';

interface ModelRow {
  connectionId: string;
  connection: string;
  model: string;
}

/** Grouped by connection; the current model is marked, and the change applies from the next run. */
export function ModelPicker({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const connections = (state.data['connections'] ?? []) as Array<{
    id: string;
    name: string;
    modelIds?: string[];
  }>;
  const rows: ModelRow[] = connections.flatMap((connection) =>
    (connection.modelIds ?? []).map((model) => ({
      connectionId: connection.id,
      connection: connection.name,
      model,
    })),
  );
  const glyphs = glyphSet(state.settings.ascii);
  const cursor = Math.min(
    store.getSnapshot().selection['model'] ?? 0,
    Math.max(0, rows.length - 1),
  );
  useInput((input, key) => {
    if (key.escape) {
      store.setOverlay(null);
      return;
    }
    if (key.downArrow || input === 'j')
      store.setSelection('model', Math.min(cursor + 1, rows.length - 1));
    if (key.upArrow || input === 'k') store.setSelection('model', Math.max(cursor - 1, 0));
    if (key.return) {
      const row = rows[cursor];
      if (row !== undefined) {
        store.selectConnection(row.connectionId, row.model);
        store.setOverlay(null);
        store.notify(`model ${row.model} applies from the next run`);
      }
    }
  });

  let lastConnection = '';
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1}>
      <Text bold>{'Model / connection'}</Text>
      {rows.length === 0 ? <Text color={theme.muted}>No connections configured.</Text> : null}
      {rows.map((row, index) => {
        const heading = row.connection !== lastConnection ? row.connection : undefined;
        lastConnection = row.connection;
        const current =
          state.selectedConnectionId === row.connectionId && state.modelId === row.model;
        return (
          <Box key={`${row.connectionId}:${row.model}`} flexDirection="column">
            {heading !== undefined ? <Text color={theme.muted}>{heading}</Text> : null}
            <Text color={index === cursor ? theme.accent : undefined}>
              {`${index === cursor ? glyphs.expanded : '  '} ${current ? glyphs.success : ' '} ${row.model}`}
            </Text>
          </Box>
        );
      })}
    </Box>
  );
}
