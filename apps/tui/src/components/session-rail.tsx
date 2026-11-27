import type * as React from 'react';
import { Box, Text } from 'ink';
import type { TuiState } from '../store/state.js';
import { theme } from '../theme/tokens.js';
import { runBadge } from '../store/run-status.js';

const MODES = ['session', 'workspace', 'activity'] as const;

export function SessionRail({ state }: { state: TuiState }): React.JSX.Element {
  const sessions = (state.data['sessions'] ?? []) as Array<{
    id: string;
    label?: string;
    state?: string;
  }>;
  const children = state.children;
  const workspaces = (state.data['workspaces'] ?? []) as Array<{
    id: string;
    path: string;
    branch: string;
  }>;
  return (
    <Box width={28} flexDirection="column" borderLeft borderColor={theme.border} paddingLeft={1}>
      <Text color={theme.muted}>
        {MODES.map((mode) => (mode === state.railMode ? `[${mode}]` : mode)).join(' ')}
      </Text>
      {state.railMode === 'session' ? (
        <>
          <Text bold>SESSION</Text>
          <Text color={theme.accent}>{state.selectedAgentId?.slice(0, 18) ?? 'no agent'}</Text>
          <Text color={theme.muted}>{state.focusedSessionId?.slice(0, 20) ?? state.runState}</Text>
          {children.map((child) => (
            <Text key={child.id} color={child.state === 'running' ? theme.info : theme.muted}>
              {`  ${state.settings.ascii ? '\\_' : '└'} ${child.agentId?.slice(0, 12) ?? child.id.slice(0, 12)} ${runBadge(child.state, state.settings.ascii).label}`}
            </Text>
          ))}
          {children.length === 0 ? <Text color={theme.muted}>no children</Text> : null}
          <Text color={theme.muted}>{`sessions: ${sessions.length}`}</Text>
        </>
      ) : state.railMode === 'workspace' ? (
        <>
          <Text bold>WORKSPACE</Text>
          {workspaces.slice(0, 5).map((workspace) => (
            <Text key={workspace.id} color={theme.muted}>{`${workspace.branch.slice(0, 24)}`}</Text>
          ))}
          {workspaces.length === 0 ? <Text color={theme.muted}>no worktrees</Text> : null}
        </>
      ) : (
        <>
          <Text bold>ACTIVITY</Text>
          <Text
            color={theme.muted}
          >{`run: ${runBadge(state.runState, state.settings.ascii).label}`}</Text>
          <Text
            color={theme.muted}
          >{`approvals: ${state.approvals.filter((a) => a.status === 'pending').length}`}</Text>
          <Text color={theme.muted}>{`events: ${state.rows.length}`}</Text>
        </>
      )}
    </Box>
  );
}
