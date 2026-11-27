import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiState } from '../../store/state.js';
import type { TuiStore } from '../../store/store.js';
import { glyphSet, theme } from '../../theme/tokens.js';
import { saveSettings } from '../../store/settings.js';
import { useListNavigation, type ListItem } from '../list.js';

const TABS = ['connections', 'agents', 'tools', 'skills', 'usage'] as const;

interface ConnectionItem extends ListItem {
  id: string;
  name: string;
  provider: string;
  status: string;
}

export function SettingsScreen({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const raw = (state.data['connections'] ?? []) as Array<{
    id: string;
    name: string;
    provider?: string;
    providerType?: string;
    status?: string;
  }>;
  const items: ConnectionItem[] = raw.map((connection) => ({
    id: connection.id,
    name: connection.name,
    provider: connection.provider ?? connection.providerType ?? 'unknown',
    status: connection.status ?? 'configured',
    text: `${connection.name} ${connection.provider ?? connection.providerType ?? ''}`,
  }));
  const agents = (state.data['agents'] ?? []) as Array<{ id: string; name: string }>;
  const glyphs = glyphSet(state.settings.ascii);
  const { visible, cursor, filter, filtering } = useListNavigation(store, 'settings', items, {
    onOpen: (item) => store.selectConnection(item.id, state.modelId),
  });
  useInput((input) => {
    const index = Number(input);
    if (index >= 1 && index <= TABS.length)
      store.setSettingsSubTab(TABS[index - 1] as TuiState['settingsSubTab']);
    if (state.settingsSubTab !== 'connections' || filtering) return;
    const selected = visible[cursor];
    if (input === 't' && selected !== undefined) void store.testConnection(selected.id);
    if (input === 'T') {
      const next = state.settings.theme === 'dark' ? 'light' : 'dark';
      store.updateSettings({ theme: next });
      saveSettings({ ...state.settings, theme: next });
    }
    if (input === 'a') {
      const ascii = !state.settings.ascii;
      store.updateSettings({ ascii });
      saveSettings({ ...state.settings, ascii });
    }
  });

  return (
    <Box flexDirection="column" flexGrow={1}>
      <Text bold>
        {`Settings  `}
        <Text color={theme.muted}>
          {TABS.map((tab, i) =>
            tab === state.settingsSubTab ? `[${i + 1}:${tab}]` : `${i + 1}:${tab}`,
          ).join(' ')}
        </Text>
      </Text>
      {filtering || filter.length > 0 ? (
        <Text color={theme.accent}>{`/ ${filter}${filtering ? glyphs.cursor : ''}`}</Text>
      ) : null}
      {state.settingsSubTab === 'connections' ? (
        <>
          {visible.length === 0 ? (
            <Text color={theme.muted}>No provider yet. Press enter to add one.</Text>
          ) : null}
          {visible.map((item, index) => (
            <Text key={item.id} color={index === cursor ? theme.accent : undefined}>
              {`${index === cursor ? glyphs.expanded : '  '} ${item.name}  ${item.provider}  ${item.status}`}
            </Text>
          ))}
          <Text color={theme.muted}>
            {`[t] test  [enter] select model  ·  credentials are masked and never displayed`}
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
      <Text color={theme.muted}>
        {`theme ${state.settings.theme} [T] toggle  ·  ASCII ${state.settings.ascii ? 'on' : 'off'} [a] toggle  ·  model ${state.modelId ?? 'default'}`}
      </Text>
    </Box>
  );
}
