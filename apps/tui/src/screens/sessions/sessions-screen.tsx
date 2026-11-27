import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiState } from '../../store/state.js';
import type { TuiStore } from '../../store/store.js';
import { runBadge } from '../../store/run-status.js';
import { truncateCells } from '../../render/text.js';
import { glyphSet, theme } from '../../theme/tokens.js';
import { useListNavigation, type ListItem } from '../list.js';

interface SessionItem extends ListItem {
  id: string;
  title: string;
  agent: string;
  state: string;
  age: string;
}

export function SessionsScreen({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const raw = (state.data['sessions'] ?? []) as Array<{
    id: string;
    label?: string;
    title?: string;
    agentId?: string;
    state?: string;
    updatedAt?: string;
  }>;
  const items: SessionItem[] = raw.map((session) => ({
    id: session.id,
    title: session.label ?? session.title ?? session.id,
    agent: session.agentId?.slice(0, 10) ?? '—',
    state: session.state ?? 'idle',
    age: session.updatedAt?.slice(0, 10) ?? 'now',
    text: `${session.label ?? session.title ?? session.id} ${session.agentId ?? ''} ${session.state ?? ''}`,
  }));
  const glyphs = glyphSet(state.settings.ascii);
  const { visible, cursor, filter, filtering } = useListNavigation(store, 'sessions', items, {
    onOpen: (item) => {
      store.focusSession(item.id);
      store.setScreen('chat');
    },
  });
  useInput((input) => {
    if (input === 'n' && !filtering) void store.newSession();
  });

  return (
    <Box flexDirection="column" flexGrow={1}>
      <Text bold>
        {`Sessions  ${' '}`}
        <Text color={theme.muted}>{`${items.length} total · [n] new · / filter`}</Text>
      </Text>
      {filtering || filter.length > 0 ? (
        <Text color={theme.accent}>{`/ ${filter}${filtering ? glyphs.cursor : ''}`}</Text>
      ) : null}
      {visible.length === 0 ? (
        <Text color={theme.muted}>No sessions yet. Press enter in chat to start one.</Text>
      ) : null}
      {visible.map((item, index) => (
        <Text key={item.id} color={index === cursor ? theme.accent : undefined}>
          {`${index === cursor ? glyphs.expanded : '  '} ${truncateCells(item.title, 40, state.settings.ascii)}  ${item.agent}  ${runBadge(item.state, state.settings.ascii).label}  ${item.age}`}
        </Text>
      ))}
    </Box>
  );
}
