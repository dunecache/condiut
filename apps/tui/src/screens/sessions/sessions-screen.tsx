import { useState } from 'react';
import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiState } from '../../store/state.js';
import type { TuiStore } from '../../store/store.js';
import { theme } from '../../theme/tokens.js';

export function SessionsScreen({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const [cursor, setCursor] = useState(0);
  const sessions = (state.data['sessions'] ?? []) as Array<{
    id: string;
    label?: string;
    state?: string;
    updatedAt?: string;
  }>;
  useInput((input, key) => {
    if (key.downArrow || input === 'j')
      setCursor((index) => Math.min(index + 1, sessions.length - 1));
    if (key.upArrow || input === 'k') setCursor((index) => Math.max(index - 1, 0));
    if (key.return) {
      const session = sessions[cursor];
      if (session !== undefined) {
        store.focusSession(session.id);
        store.setScreen('chat');
      }
    }
  });
  return (
    <Box flexDirection="column" flexGrow={1}>
      <Text bold>
        {`Sessions  ${''}`}
        <Text color={theme.muted}>{`${sessions.length} total · [enter] resume in chat`}</Text>
      </Text>
      {sessions.length === 0 ? (
        <Text color={theme.muted}>No sessions yet. Start one from chat.</Text>
      ) : null}
      {sessions.map((session, index) => (
        <Text key={session.id} color={index === cursor ? theme.accent : undefined}>
          {`${index === cursor ? '> ' : '  '}${session.id.slice(0, 14)}  ${session.state ?? 'idle'}  ${session.label ?? ''}`}
        </Text>
      ))}
    </Box>
  );
}
