import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiStore } from '../store/store.js';
import type { TuiState } from '../store/state.js';
import { theme } from '../theme/tokens.js';

export function SessionPicker({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const sessions = (state.data['sessions'] ?? []) as Array<{ id: string; label?: string }>;
  const index = Math.min(
    store.getSnapshot().selection['session-picker'] ?? 0,
    Math.max(0, sessions.length - 1),
  );
  useInput((input, key) => {
    if (key.escape) {
      store.setOverlay(null);
      return;
    }
    if (key.downArrow || input === 'j')
      store.setSelection('session-picker', Math.min(index + 1, sessions.length - 1));
    if (key.upArrow || input === 'k') store.setSelection('session-picker', Math.max(index - 1, 0));
    if (key.return) {
      const session = sessions[index];
      if (session !== undefined) {
        store.focusSession(session.id);
        store.setOverlay(null);
        store.setScreen('chat');
      }
    }
  });
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1}>
      <Text bold>Switch session</Text>
      {sessions.length === 0 ? <Text color={theme.muted}>No sessions yet.</Text> : null}
      {sessions.map((session, i) => (
        <Text key={session.id} color={i === index ? theme.accent : theme.muted}>
          {`${i === index ? '> ' : '  '}${session.id.slice(0, 18)} ${session.label ?? ''}`}
        </Text>
      ))}
    </Box>
  );
}
