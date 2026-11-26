import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiState } from '../../store/state.js';
import type { TuiStore } from '../../store/store.js';
import { theme } from '../../theme/tokens.js';
import { saveSettings } from '../../store/settings.js';

const TABS = ['connections', 'agents', 'tools', 'skills', 'usage'] as const;

export function SettingsScreen({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  useInput((input) => {
    const index = Number(input);
    if (index >= 1 && index <= TABS.length)
      store.setSettingsSubTab(TABS[index - 1] as TuiState['settingsSubTab']);
    if (input === 't') {
      const next = state.settings.theme === 'dark' ? 'light' : 'dark';
      store.updateSettings({ theme: next });
      saveSettings({ ...state.settings, theme: next });
    }
  });
  const connections = (state.data['connections'] ?? []) as Array<{
    id: string;
    name: string;
    baseUrl?: string;
  }>;
  const agents = (state.data['agents'] ?? []) as Array<{ id: string; name: string }>;
  return (
    <Box flexDirection="row" flexGrow={1}>
      <Box width={16} flexDirection="column">
        {TABS.map((tab, index) => (
          <Text
            key={tab}
            color={tab === state.settingsSubTab ? theme.accent : theme.muted}
          >{`${index + 1}:${tab}`}</Text>
        ))}
      </Box>
      <Box flexDirection="column" flexGrow={1}>
        <Text bold>{`Settings / ${state.settingsSubTab}`}</Text>
        {state.settingsSubTab === 'connections' ? (
          <>
            {connections.length === 0 ? (
              <Text color={theme.muted}>No connections configured.</Text>
            ) : null}
            {connections.map((connection) => (
              <Text
                key={connection.id}
              >{`${connection.name}  ${connection.baseUrl ?? ''}  [${connection.id.slice(0, 12)}]`}</Text>
            ))}
            <Text color={theme.muted}>
              Connection IDs are opaque refs; credentials never shown.
            </Text>
          </>
        ) : state.settingsSubTab === 'agents' ? (
          agents.length === 0 ? (
            <Text color={theme.muted}>No agents configured.</Text>
          ) : (
            agents.map((agent) => (
              <Text key={agent.id}>{`${agent.name}  ${agent.id.slice(0, 14)}`}</Text>
            ))
          )
        ) : state.settingsSubTab === 'usage' ? (
          <Text>{`requests ${state.usage.requests} · ${state.usage.inputTokens}/${state.usage.outputTokens} tok · $${(state.usage.costMicros / 1e6).toFixed(2)}`}</Text>
        ) : (
          <Text
            color={theme.muted}
          >{`${state.settingsSubTab} settings are managed through the API.`}</Text>
        )}
        <Text color={theme.muted}>{`theme ${state.settings.theme} [t] toggle`}</Text>
      </Box>
    </Box>
  );
}
