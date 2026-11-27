import type * as React from 'react';
import { Text } from 'ink';
import { statusLine, type TuiState } from '../store/state.js';
import { isActiveRun } from '../store/run-status.js';
import { glyphSet, theme } from '../theme/tokens.js';

export function StatusLine({ state }: { state: TuiState }): React.JSX.Element {
  const badge = statusLine(state);
  const tokens = state.usage.inputTokens + state.usage.outputTokens;
  const glyphs = glyphSet(state.settings.ascii);
  const pending = state.approvals.filter((item) => item.status === 'pending').length;
  return (
    <Text>
      <Text color={theme.accent}>◈ conduit</Text>
      {'   '}
      <Text color={theme.muted}>{state.selectedAgentId?.slice(0, 14) ?? 'no agent'}</Text>
      {' · '}
      <Text color={theme[badge.color]}>{badge.label}</Text>
      {isActiveRun(state.runState) ? (
        <Text color={theme.muted}>{` · esc to interrupt`}</Text>
      ) : null}
      {pending > 0 ? <Text color={theme.warn}>{` ${glyphs.approval} waiting for you`}</Text> : null}
      {' · '}
      <Text color={theme.muted}>{state.modelId ?? 'no model'}</Text>
      {' · '}
      <Text>{`${tokens.toLocaleString()} tok`}</Text>
      {' · '}
      <Text color={theme.muted}>{`$${(state.usage.costMicros / 1_000_000).toFixed(2)}`}</Text>
      {state.toasts[0] !== undefined ? (
        <Text color={theme.warn}>{`  ${state.toasts[0].message}`}</Text>
      ) : null}
    </Text>
  );
}
