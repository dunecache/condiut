import { useState } from 'react';
import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiState } from '../../store/state.js';
import type { TuiStore } from '../../store/store.js';
import { runBadge } from '../../store/run-status.js';
import { theme } from '../../theme/tokens.js';
import { Transcript } from '../../components/transcript.js';
import { Composer } from '../../components/composer.js';
import { SessionRail } from '../../components/session-rail.js';

/** Chat is home: everything else is one key away and one `esc` back. */
export function ChatScreen({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const { width, height } = state.viewport;
  const [toolCursor, setToolCursor] = useState(0);
  const [expandedId, setExpandedId] = useState<string | undefined>(undefined);
  const toolRows = state.rows.filter((row) => row.kind === 'tool');
  const badge = runBadge(state.runState, state.settings.ascii);

  useInput((input, key) => {
    const current = store.getSnapshot();
    if (current.overlay !== null || current.focusArea !== 'transcript') return;
    const rows = current.rows.filter((row) => row.kind === 'tool');
    if (key.downArrow || input === 'j')
      setToolCursor((index) => Math.min(index + 1, Math.max(0, rows.length - 1)));
    if (key.upArrow || input === 'k') setToolCursor((index) => Math.max(index - 1, 0));
    if (key.return) {
      const row = rows[toolCursor];
      if (row !== undefined) {
        if (expandedId === row.id) store.setDiff(row.output ?? row.args ?? '');
        else setExpandedId(row.id);
      }
    }
  });

  if (width < 40 || height < 12) {
    return (
      <Box flexDirection="column" flexGrow={1}>
        <Text color={theme.warn}>{'Terminal too small'}</Text>
        <Text color={theme.muted}>{`${width} cols × ${height} rows · runs continue`}</Text>
      </Box>
    );
  }

  const compact = width < 60;
  const railVisible = state.railVisible && width >= 100;
  const selectedId = toolRows[toolCursor]?.id;

  return (
    <Box flexDirection="row" flexGrow={1}>
      <Box flexDirection="column" flexGrow={1}>
        {compact ? (
          <Text bold>{`conduit · chat  ${badge.label}`}</Text>
        ) : (
          <Text bold>
            {'conduit · chat'}
            <Text color={theme.muted}>
              {`  ${state.focusedSessionId?.slice(0, 14) ?? 'no session'}  ·  `}
            </Text>
            <Text color={theme[badge.color]}>{badge.label}</Text>
          </Text>
        )}
        <Transcript state={state} store={store} expandedId={expandedId} selectedId={selectedId} />
        <Composer state={state} store={store} />
        {!compact ? (
          <Text color={theme.muted}>
            {`ctrl+k palette · ctrl+o transcript · ctrl+b rail · ? help`}
          </Text>
        ) : (
          <Text color={theme.muted}>{'esc stop · ? help'}</Text>
        )}
      </Box>
      {railVisible ? <SessionRail state={state} /> : null}
    </Box>
  );
}
