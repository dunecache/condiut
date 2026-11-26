import type * as React from 'react';
import { Text } from 'ink';
import { statusLine, type TuiState } from '../store/state.js';
import { theme } from '../theme/tokens.js';

export function StatusLine({ state }: { state: TuiState }): React.JSX.Element {
  const badge = statusLine(state);
  const tokens = state.usage.inputTokens + state.usage.outputTokens;
  return (
    <Text>
      <Text color={theme.accent}>◈ conduit</Text>
      {'   '}
      <Text color={theme.muted}>{state.selectedAgentId?.slice(0, 14) ?? 'no agent'}</Text>
      {' · '}
      <Text color={theme[badge.color]}>{badge.label}</Text>
      {' · '}
      <Text color={theme.muted}>{state.modelId ?? 'no model'}</Text>
      {' · '}
      <Text>{`${tokens.toLocaleString()} tok`}</Text>
      {' · '}
      <Text color={theme.muted}>{`$${(state.usage.costMicros / 1_000_000).toFixed(2)}`}</Text>
    </Text>
  );
}
