import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiState } from '../store/state.js';
import type { TuiStore } from '../store/store.js';
import { glyphSet, theme } from '../theme/tokens.js';

/** In-flow security boundary: the card never floats and the decision keys are guarded by the store. */
export function ApprovalPrompt({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element | null {
  const pending = state.approvals.filter((item) => item.status === 'pending');
  const top = pending.find((item) => item.id === state.focusedApprovalId) ?? pending[0];
  const glyphs = glyphSet(state.settings.ascii);

  useInput((input, key) => {
    const current = store.getSnapshot();
    if (current.overlay !== null || current.focusArea !== 'approval') return;
    if (key.ctrl || key.meta || key.return) return; // enter never approves
    if (input === 'a' || input === 'd') {
      void store.decideApproval(input === 'a' ? 'approved' : 'denied');
    } else if (input === 'v') {
      const focused = current.approvals.find((item) => item.id === current.focusedApprovalId);
      if (focused !== undefined) store.setDiff(focused.input);
    }
  });

  if (top === undefined) return null;
  const remaining =
    top.expiresAt === undefined
      ? null
      : Math.max(0, Math.ceil((top.expiresAt - Date.now()) / 1000));
  const minutes = Math.floor((remaining ?? 0) / 60);
  const seconds = (remaining ?? 0) % 60;
  const countdown =
    remaining === null ? '' : `denies in ${minutes}:${String(seconds).padStart(2, '0')}`;
  const urgent = remaining !== null && remaining < 10;
  const accent = urgent ? theme.error : theme.warn;
  const truncated = top.input.length > 400;
  const workspace = (state.data['workspaces'] ?? [])[0] as { path?: string } | undefined;

  return (
    <Box flexDirection="column" borderStyle="round" borderColor={accent} paddingX={1}>
      <Text bold color={accent}>
        {`${glyphs.approval} Approval needed${countdown === '' ? '' : `   ${countdown}`}`}
      </Text>
      <Text color={theme.muted}>{top.tool}</Text>
      <Text>{`$ ${truncated ? `${top.input.slice(0, 300)} … [v] view full` : top.input}`}</Text>
      <Text color={theme.muted}>{`cwd  ${workspace?.path ?? 'workspace'}`}</Text>
      <Text color={theme.muted}>{`rule ${top.rule} · ${top.tool}`}</Text>
      <Text color={theme.muted}>
        {`[a] approve once   [d] deny   [v] view full${pending.length > 1 ? `   ${pending.indexOf(top) + 1} of ${pending.length}` : ''}`}
      </Text>
    </Box>
  );
}
