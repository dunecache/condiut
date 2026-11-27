import { memo } from 'react';
import type * as React from 'react';
import { Box, Text } from 'ink';
import type { ChatRow, TuiState } from '../store/state.js';
import type { TuiStore } from '../store/store.js';
import { wrapCells } from '../render/text.js';
import { glyphSet, theme } from '../theme/tokens.js';
import { ToolCard } from './tool-card.js';
import { ApprovalPrompt } from './approval-prompt.js';

const Row = memo(function Row({
  row,
  expanded,
  ascii,
  width,
  selected,
}: {
  row: ChatRow;
  expanded: boolean;
  ascii: boolean;
  width: number;
  selected: boolean;
}): React.JSX.Element {
  const glyphs = glyphSet(ascii);
  if (row.kind === 'tool') {
    return <ToolCard row={row} expanded={expanded} ascii={ascii} width={width} />;
  }
  if (row.kind === 'approval') {
    const status = row.status === 'approved' ? glyphs.success : glyphs.failure;
    return (
      <Text color={row.status === 'approved' ? theme.accent : theme.error}>
        {`${status} ${row.status ?? 'pending'} · ${row.tool ?? 'tool'}`}
      </Text>
    );
  }
  if (row.kind === 'error') {
    return (
      <Box flexDirection="column">
        <Text color={theme.error}>{`${glyphs.failure} Run failed: ${row.text}`}</Text>
        <Text color={theme.muted}>{'r retry · m switch model · enter details'}</Text>
      </Box>
    );
  }
  if (row.kind === 'child') {
    const done = row.status === 'done' || row.status === 'ok';
    return (
      <Text color={done ? theme.accent : theme.muted}>
        {`  ${glyphs.child} ${done ? glyphs.success : glyphs.spinner[0]} ${row.text}  ${row.status ?? 'running'}`}
      </Text>
    );
  }
  const user = row.kind === 'user';
  const lines = wrapCells(row.text || glyphs.cursor, Math.min(88, Math.max(20, width - 4)));
  return (
    <Box flexDirection="column" marginBottom={user ? 1 : 0}>
      {user ? (
        <Text color={theme.text}>{`${glyphs.user} ${lines.join('\n')}`}</Text>
      ) : (
        <>
          <Text
            color={theme.text}
          >{`${glyphs.assistant} ${lines.join('\n')}${row.streaming ? glyphs.cursor : ''}`}</Text>
        </>
      )}
      {selected ? <Text color={theme.faint}>{'^ selected'}</Text> : null}
    </Box>
  );
});

/** App-owned virtualised view: only the visible slice is rendered, streaming deltas touch one row. */
export function Transcript({
  state,
  store,
  expandedId,
  selectedId,
}: {
  state: TuiState;
  store: TuiStore;
  expandedId?: string;
  selectedId?: string;
}): React.JSX.Element {
  const width = state.viewport.width;
  const available = Math.max(4, state.viewport.height - 8);
  const rows = state.rows;
  const visible = state.follow
    ? rows.slice(-available)
    : rows.slice(
        Math.max(0, rows.length - state.scrollOffset - available),
        Math.max(0, rows.length - state.scrollOffset),
      );
  const newLines = Math.max(0, rows.length - state.followAnchor);
  const wrapWidth = Math.min(
    88,
    Math.max(20, width - (state.railVisible && width >= 100 ? 30 : 0)),
  );

  if (rows.length === 0) {
    return <Text color={theme.muted}>No conversation yet. Type a message or / for commands.</Text>;
  }
  return (
    <Box flexDirection="column" flexGrow={1}>
      {visible.map((row) =>
        row.kind === 'approval' &&
        row.status === 'pending' &&
        row.id === `approval-${state.focusedApprovalId}` ? (
          <ApprovalPrompt key={row.id} state={state} store={store} />
        ) : (
          <Row
            key={row.id}
            row={row}
            expanded={row.id === expandedId}
            ascii={state.settings.ascii}
            width={wrapWidth}
            selected={row.id === selectedId}
          />
        ),
      )}
      {!state.follow && newLines > 0 ? (
        <Text color={theme.accent}>{`↓ ${newLines} new lines · end to jump`}</Text>
      ) : null}
    </Box>
  );
}
