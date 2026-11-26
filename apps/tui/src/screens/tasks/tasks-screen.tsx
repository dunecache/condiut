import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiState } from '../../store/state.js';
import type { TuiStore } from '../../store/store.js';
import { theme } from '../../theme/tokens.js';

const TABS = ['tasks', 'runs', 'teams', 'approvals'] as const;

export function TasksScreen({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  useInput((input) => {
    const index = Number(input);
    if (index >= 1 && index <= TABS.length)
      store.setTaskSubTab(TABS[index - 1] as TuiState['taskSubTab']);
  });
  const tasks = (state.data['tasks'] ?? []) as Array<{
    id: string;
    objective?: string;
    state?: string;
  }>;
  const teams = (state.data['teams'] ?? []) as Array<{ id: string; name: string }>;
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
      {state.taskSubTab === 'tasks' ? (
        tasks.length === 0 ? (
          <Text color={theme.muted}>No objectives yet. Tasks are created by runs and teams.</Text>
        ) : (
          tasks.map((task) => (
            <Text key={task.id}>{`${task.state ?? 'pending'}  ${task.objective ?? task.id}`}</Text>
          ))
        )
      ) : state.taskSubTab === 'runs' ? (
        <Text color={theme.muted}>
          {state.runState === 'idle' ? 'No runs in this session.' : `active run: ${state.runState}`}
        </Text>
      ) : state.taskSubTab === 'teams' ? (
        teams.length === 0 ? (
          <Text color={theme.muted}>No teams configured.</Text>
        ) : (
          teams.map((team) => <Text key={team.id}>{`team  ${team.name}`}</Text>)
        )
      ) : state.approvals.length === 0 ? (
        <Text color={theme.muted}>No approvals recorded in this session.</Text>
      ) : (
        state.approvals.map((approval) => (
          <Text
            key={approval.id}
            color={approval.status === 'pending' ? theme.warning : theme.muted}
          >
            {`${approval.status}  ${approval.tool}  ${approval.rule}`}
          </Text>
        ))
      )}
    </Box>
  );
}
