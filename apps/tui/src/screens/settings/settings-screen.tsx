import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiStore } from '../../store/store.js';
import { saveSettings } from '../../store/settings.js';
import type { TuiState } from '../../store/state.js';

export function SettingsScreen({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  useInput((input) => {
    if (input === 't') {
      const theme = state.settings.theme === 'dark' ? 'light' : 'dark';
      store.updateSettings({ theme });
      saveSettings({ ...state.settings, theme });
    }
  });
  return (
    <Box flexDirection="column">
      <Text bold>Settings</Text>
      <Text>Theme: {state.settings.theme} [t] toggle</Text>
      <Text>Budget warning: {state.settings.budgetWarning} tokens</Text>
    </Box>
  );
}
