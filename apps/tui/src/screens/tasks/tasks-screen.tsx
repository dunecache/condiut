import { useState } from 'react';
import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiState } from '../../store/state.js';
import type { TuiStore } from '../../store/store.js';
import { runBadge } from '../../store/run-status.js';
import { truncateCells } from '../../render/text.js';
import { glyphSet, theme } from '../../theme/tokens.js';
import { useListNavigation, type ListItem } from '../list.js';

const TABS = ['tasks', 'runs', 'teams', 'approvals'] as const;

interface TaskItem extends ListItem {
  id: string;
  state: string;
  objective: string;
  agent: string;
}

export function TasksScreen({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const glyphs = glyphSet(state.settings.ascii);
  const raw = (state.data['tasks'] ?? []) as Array<{
    id: string;
    objective?: string;
    state?: string;
    agentId?: string;
  }>;
  const teams = (state.data['teams'] ?? []) as Array<{
    id: string;
    name: string;
    managerId?: string;
  }>;
  const items: TaskItem[] = raw.map((task) => ({
    id: task.id,
    state: task.state ?? 'pending',
    objective: task.objective ?? task.id,
    agent: task.agentId?.slice(0, 12) ?? '—',
    text: `${task.state ?? ''} ${task.objective ?? ''} ${task.agentId ?? ''}`,
  }));
  const approvalItems: ListItem[] = state.approvals.map((approval) => ({
    id: approval.id,
    text: `${approval.status} ${approval.tool} ${approval.rule}`,
  }));
  const activeItems = state.taskSubTab === 'approvals' ? approvalItems : items;
  const { visible, cursor, filter, filtering } = useListNavigation(store, 'tasks', activeItems, {
    onCancel: () => {
      if (!confirmCancel) setConfirmCancel(true);
      else {
        store.cancelRun();
        setConfirmCancel(false);
      }
    },
  });
  useInput((input) => {
    const index = Number(input);
    if (index >= 1 && index <= TABS.length)
      store.setTaskSubTab(TABS[index - 1] as TuiState['taskSubTab']);
  });

  return (
    <Box flexDirection="column" flexGrow={1}>
      <Text bold>
        {`Tasks  `}
        <Text color={theme.muted}>
          {TABS.map((tab, i) =>
            tab === state.taskSubTab ? `[${i + 1}:${tab}]` : `${i + 1}:${tab}`,
          ).join(' ')}
        </Text>
      </Text>
      {teams[0] !== undefined && state.taskSubTab === 'tasks' ? (
        <Text color={theme.muted}>
          {`TEAM ${teams[0].name} · manager: ${teams[0].managerId?.slice(0, 12) ?? 'lead'}`}
        </Text>
      ) : null}
      {filtering || filter.length > 0 ? (
        <Text color={theme.accent}>{`/ ${filter}${filtering ? glyphs.cursor : ''}`}</Text>
      ) : null}
      {state.taskSubTab === 'tasks' || state.taskSubTab === 'approvals' ? (
        visible.length === 0 ? (
          <Text color={theme.muted}>Nothing here yet.</Text>
        ) : (
          visible.map((item, index) => {
            const task = item as TaskItem;
            return (
              <Text key={item.id} color={index === cursor ? theme.accent : undefined}>
                {`${index === cursor ? glyphs.expanded : '  '} ${runBadge(task.state ?? '', state.settings.ascii).label}  ${truncateCells(task.objective ?? item.text, 40, state.settings.ascii)}  ${task.agent ?? ''}`}
              </Text>
            );
          })
        )
      ) : state.taskSubTab === 'runs' ? (
        <Text color={theme.muted}>
          {state.runState === 'idle'
            ? 'No runs in this session.'
            : `active run: ${runBadge(state.runState, state.settings.ascii).label}`}
        </Text>
      ) : teams.length === 0 ? (
        <Text color={theme.muted}>No teams configured.</Text>
      ) : (
        teams.map((team) => <Text key={team.id}>{`team  ${team.name}`}</Text>)
      )}
      {confirmCancel ? (
        <Text color={theme.warn}>{'Press c again to cancel the focused run'}</Text>
      ) : null}
    </Box>
  );
}
