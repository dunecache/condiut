import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiState } from '../../store/state.js';

const MAX_LINES = 20;
const truncate = (text: string): string => {
  const lines = text.split('\n');
  return lines.length > MAX_LINES
    ? `${lines.slice(0, MAX_LINES).join('\n')}\n[view in pager — ${lines.length - MAX_LINES} more lines]`
    : text;
};

export function WorkspaceScreen({ state }: { state: TuiState }): React.JSX.Element {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const pending = state.approvals.find((approval) => approval.status === 'pending');

  useInput((input) => {
    if (input === 'x') {
      const last = state.tools[state.tools.length - 1];
      if (last !== undefined) {
        const next = new Set(expanded);
        if (next.has(last.id)) next.delete(last.id);
        else next.add(last.id);
        setExpanded(next);
      }
    }
  });

  return (
    <Box flexDirection="column">
      <Text bold>Workspace</Text>
      <Box flexDirection="column" flexGrow={1}>
        {state.messages.map((message) => (
          <Text key={message.id} color={message.role === 'user' ? 'cyan' : undefined}>
            {message.role}: {truncate(message.content)}
          </Text>
        ))}
      </Box>
      {state.tools.map((tool) => (
        <Box key={tool.id} flexDirection="column">
          <Text>
            {expanded.has(tool.id) ? '[-]' : '[+]'} {tool.tool} ({tool.durationMs}ms){' '}
            {tool.ok ? 'ok' : 'failed'}
          </Text>
          {expanded.has(tool.id) ? <Text>{truncate(tool.output || tool.input)}</Text> : null}
        </Box>
      ))}
      {pending !== undefined ? (
        <Box borderStyle="round" borderColor="yellow">
          <Text>Approval required: {pending.tool} — [a] approve [d] deny</Text>
        </Box>
      ) : null}
      <Text dimColor>
        run: {state.runState} · [x] expand tool · [a] approve · [d] deny · [c] cancel
      </Text>
    </Box>
  );
}
