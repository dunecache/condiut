import { useState } from 'react';
import type * as React from 'react';
import { Box, Text, useStdout, useInput } from 'ink';
import type { TuiState } from '../../store/state.js';
import type { TuiStore } from '../../store/store.js';
import { theme } from '../../theme/tokens.js';
import { Transcript } from '../../components/transcript.js';
import { ApprovalPrompt } from '../../components/approval-prompt.js';
import { Composer } from '../../components/composer.js';
import { SessionRail } from '../../components/session-rail.js';

export function ChatScreen({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const { stdout } = useStdout();
  const terminal = stdout as NodeJS.WriteStream & { columns?: number };
  const railVisible = state.railVisible && (terminal.columns ?? 80) >= 100;
  const sessions = (state.data['sessions'] ?? []) as Array<{ id: string; state?: string }>;
  const [toolCursor, setToolCursor] = useState(0);
  const [expandedId, setExpandedId] = useState<string | undefined>(undefined);
  const toolRows = state.rows.filter((row) => row.kind === 'tool');
  useInput((input, key) => {
    if (state.promptFocus || state.overlay !== null) return;
    if (key.downArrow || input === 'j')
      setToolCursor((index) => Math.min(index + 1, toolRows.length - 1));
    if (key.upArrow || input === 'k') setToolCursor((index) => Math.max(index - 1, 0));
    if (input === 'x') {
      const row = toolRows[toolCursor];
      if (row !== undefined) setExpandedId((current) => (current === row.id ? undefined : row.id));
    }
    if (key.return && expandedId !== undefined)
      store.setDiff(state.rows.find((row) => row.id === expandedId)?.output ?? '');
  });
  return (
    <Box flexDirection="row" flexGrow={1}>
      <Box flexDirection="column" flexGrow={1}>
        <Text bold>
          {'Chat  '}
          <Text color={theme.muted}>
            {`${state.focusedSessionId?.slice(0, 14) ?? 'no session'} · ${state.rows.filter((row) => row.kind === 'user').length} turns`}
          </Text>
          {state.focusedChildId !== undefined ? (
            <Text color={theme.info}>{`  / ${state.focusedChildId.slice(0, 12)}  [esc back]`}</Text>
          ) : null}
        </Text>
        <Transcript rows={state.rows} expandedId={expandedId} />
        <ApprovalPrompt approvals={state.approvals} />
        <Composer state={state} store={store} />
        <Text color={theme.muted}>{`sessions ${sessions.length} · ctrl+b rail · x tool`}</Text>
      </Box>
      {railVisible ? <SessionRail state={state} /> : null}
    </Box>
  );
}
