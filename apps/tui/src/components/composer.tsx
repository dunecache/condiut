import { useState } from 'react';
import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import { findSlashCommand } from '../commands/registry.js';
import type { TuiStore } from '../store/store.js';
import type { TuiState } from '../store/state.js';
import { theme } from '../theme/tokens.js';

export function Composer({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const [focused, setFocused] = useState(false);
  const blocked = state.approvals.some((approval) => approval.status === 'pending');
  useInput((input, key) => {
    if (blocked) return;
    if (!focused) {
      if (input === 'i' || input === '/') {
        setFocused(true);
        if (input === '/') store.setPrompt('/');
      }
      return;
    }
    if (key.escape) {
      setFocused(false);
      return;
    }
    if (key.return) {
      const text = state.prompt.trim();
      if (text.startsWith('/')) {
        const command = findSlashCommand(text);
        command?.run({ store });
        store.setPrompt('');
      } else if (text.length > 0) {
        void store.runPrompt(text);
        store.setPrompt('');
      }
      setFocused(false);
      return;
    }
    if (key.backspace || key.delete) {
      store.setPrompt(state.prompt.slice(0, -1));
      return;
    }
    if (key.tab) return;
    if (input.length === 1 && !key.ctrl) store.setPrompt(state.prompt + input);
  });
  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor={focused ? theme.accent : theme.border}
    >
      <Text color={focused ? theme.text : theme.muted}>
        {focused ? `› ${state.prompt}` : '/ commands · @ agents · i to type'}
      </Text>
      {blocked ? (
        <Text color={theme.warning}>Run waiting for approval — resolve the prompt above.</Text>
      ) : null}
    </Box>
  );
}
