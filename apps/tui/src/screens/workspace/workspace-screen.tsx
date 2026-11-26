import { useState } from 'react';
import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiStore } from '../../store/store.js';
import type { TuiState } from '../../store/state.js';

const MAX_LINES = 6;
const truncate = (text: string): string => {
  const lines = text.split('\n');
  return lines.length > MAX_LINES
    ? `${lines.slice(0, MAX_LINES).join('\n')}\n[view in pager — ${lines.length - MAX_LINES} more lines]`
    : text;
};

export function WorkspaceScreen({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const pending = state.approvals.find((approval) => approval.status === 'pending');

  useInput((input, key) => {
    if (!state.promptFocus) {
      if (input === 'i') {
        store.setPromptFocus(true);
        return;
      }
      if (input === 'x') {
        const last = state.tools[state.tools.length - 1];
        if (last !== undefined) {
          const next = new Set(expanded);
          if (next.has(last.id)) next.delete(last.id);
          else next.add(last.id);
          setExpanded(next);
        }
      }
      return;
    }
    if (key.escape) {
      store.setPromptFocus(false);
      return;
    }
    if (key.return) {
      if (state.prompt.trim().length > 0) void store.runPrompt(state.prompt);
      store.setPromptFocus(false);
      return;
    }
    if (key.backspace || key.delete) {
      store.setPrompt(state.prompt.slice(0, -1));
      return;
    }
    if (input.length === 1 && !key.ctrl && !key.tab) store.setPrompt(state.prompt + input);
  });

  return (
    <Box flexDirection="column" flexGrow={1}>
      <Box flexDirection="column" flexGrow={1}>
        {state.messages.length === 0 ? (
          <Text dimColor>
            {'No conversation yet. Press i to send a prompt to the selected agent.'}
          </Text>
        ) : null}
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
          <Text>{`Approval required: ${pending.tool} — [a] approve [d] deny`}</Text>
        </Box>
      ) : null}
      <Box borderStyle="round" borderColor={state.promptFocus ? 'cyan' : 'gray'}>
        <Text>
          {state.promptFocus
            ? `> ${state.prompt}`
            : `[i] ${state.prompt || 'Type a prompt for the selected agent'}`}
        </Text>
      </Box>
    </Box>
  );
}
