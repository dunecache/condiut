import type * as React from 'react';
import { Box, Text } from 'ink';
import type { ApprovalView } from '../store/state.js';
import { theme } from '../theme/tokens.js';

/** In-flow security boundary: never remove optimistically; show deadline and exact input. */
export function ApprovalPrompt({ approvals }: { approvals: ApprovalView[] }): React.JSX.Element | null {
  const pending = approvals.filter((item) => item.status === 'pending');
  if (pending.length === 0) return null;
  const top = pending[0] as ApprovalView;
  const remaining =
    top.expiresAt === undefined
      ? null
      : Math.max(0, Math.ceil((top.expiresAt - Date.now()) / 1000));
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.warning}>
      <Text color={theme.warning}>
        {`⚠ permission required${remaining === null ? '' : `  ${`00:${String(remaining).padStart(2, '0')}`}`}`}
      </Text>
      <Text>{`${top.tool} → ${top.input.slice(0, 70)}`}</Text>
      <Text color={theme.muted}>{`tool: ${top.tool} · rule: ${top.rule} · run: ${top.runId}`}</Text>
      <Text>{'[a] approve   [d] deny'}</Text>
      {pending.length > 1 ? (
        <Text color={theme.muted}>{`${pending.length - 1} more pending`}</Text>
      ) : null}
    </Box>
  );
}
