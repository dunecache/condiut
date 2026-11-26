import type * as React from 'react';
import { Box, Text } from 'ink';
import type { TuiState } from '../../store/state.js';
import type { TuiStore } from '../../store/store.js';
import { theme } from '../../theme/tokens.js';

export function WorkspacesScreen({
  state,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const workspaces = (state.data['workspaces'] ?? []) as Array<{
    id: string;
    path: string;
    branch: string;
  }>;
  const projects = (state.data['projects'] ?? []) as Array<{
    id: string;
    name: string;
    path: string;
  }>;
  return (
    <Box flexDirection="column" flexGrow={1}>
      <Text bold>
        {`Workspaces  `}
        <Text
          color={theme.muted}
        >{`${workspaces.length} worktrees · detection only, no merge`}</Text>
      </Text>
      {projects[0] !== undefined ? (
        <Text color={theme.muted}>{`${projects[0].name} · ${projects[0].path}`}</Text>
      ) : null}
      {workspaces.length === 0 ? <Text color={theme.muted}>No worktrees assigned yet.</Text> : null}
      {workspaces.map((workspace) => (
        <Text key={workspace.id}>{`  ${workspace.branch.slice(0, 34)}  ${workspace.path}`}</Text>
      ))}
      <Text color={theme.warning}>A worktree is not a security sandbox.</Text>
    </Box>
  );
}
