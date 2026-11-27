import { useState } from 'react';
import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import { COMMANDS, findSlashCommand, fuzzyFilter } from '../commands/registry.js';
import type { TuiStore } from '../store/store.js';
import type { TuiState } from '../store/state.js';
import { glyphSet, theme } from '../theme/tokens.js';

const MAX_ROWS = 8;

/** The draft lives in the store, so switching screens, overlays or focus can never erase it. */
export function Composer({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const [suggestionsOpen, setSuggestionsOpen] = useState(true);
  const focused = state.focusArea === 'composer';
  const blocked = state.approvals.some((approval) => approval.status === 'pending');
  const glyphs = glyphSet(state.settings.ascii);
  const lines = state.prompt.split('\n');
  const pasted = lines.length > 10;
  const visible = lines.slice(-MAX_ROWS);
  const suggestions =
    focused && suggestionsOpen && state.prompt.startsWith('/')
      ? fuzzyFilter(COMMANDS, state.prompt).slice(0, 6)
      : [];

  useInput((input, key) => {
    // Read the store at key time: a sibling handler may have opened an overlay or moved focus.
    const current = store.getSnapshot();
    const isFocused = current.focusArea === 'composer';
    if (current.overlay !== null) return;
    if (!isFocused) {
      if (input === 'i' || input === '/') {
        store.setFocusArea('composer');
        if (input === '/') store.setPrompt('/');
        setSuggestionsOpen(true);
      }
      return;
    }
    if (key.escape) {
      if (suggestions.length > 0) setSuggestionsOpen(false);
      else store.setFocusArea('transcript');
      return;
    }
    if (current.prompt.length === 0 && input === '?') {
      store.setOverlay('help');
      return;
    }
    if (key.return && !key.meta && !(key.ctrl && input === 'j')) {
      const text = current.prompt.trim();
      if (text.startsWith('/')) {
        store.recordHistory(text);
        findSlashCommand(text)?.run({ store });
        store.setPrompt('');
      } else if (text.length > 0) {
        store.recordHistory(text);
        void store.runPrompt(text);
        store.setPrompt('');
      }
      setSuggestionsOpen(true);
      return;
    }
    if ((key.return && (key.meta || (key.ctrl && input === 'j'))) || (key.ctrl && input === 'j')) {
      store.setPrompt(`${current.prompt}\n`);
      return;
    }
    if (key.upArrow) {
      store.browseHistory(-1);
      return;
    }
    if (key.downArrow) {
      store.browseHistory(1);
      return;
    }
    if (key.tab) {
      const command = suggestions[0];
      if (command !== undefined) {
        const completion = (command.aliases ?? [])[0] ?? `/${command.id}`;
        store.setPrompt(`${completion} `);
        setSuggestionsOpen(false);
      }
      return;
    }
    if (key.backspace || key.delete) {
      store.setPrompt(current.prompt.slice(0, -1));
      return;
    }
    if (key.ctrl || key.meta) return;
    store.noteTyping();
    store.setPrompt(current.prompt + input);
    if (input.includes('\n')) setSuggestionsOpen(false);
  });

  return (
    <Box flexDirection="column">
      {suggestions.length > 0 ? (
        <Box flexDirection="column">
          <Text color={theme.muted}>commands</Text>
          {suggestions.map((command, index) => (
            <Text
              key={command.id}
              color={index === 0 ? theme.accent : theme.muted}
            >{`${index === 0 ? glyphs.expanded : ' '} ${command.aliases?.[0] ?? `/${command.id}`}  ${command.label}`}</Text>
          ))}
        </Box>
      ) : null}
      <Text color={focused ? theme.text : theme.muted}>
        {focused
          ? visible.map((line, index) => (
              <Text key={index}>
                {index === 0 ? `${glyphs.user} ` : '  '}
                {pasted && index === 0 ? `[pasted ${lines.length} lines]` : line}
                {index === visible.length - 1 ? glyphs.cursor : ''}
              </Text>
            ))
          : `${glyphs.user} Type a message, / for commands`}
      </Text>
      {state.queued.length > 0 ? (
        <Text color={theme.warn}>{`${state.queued.length} queued · ↑ to edit`}</Text>
      ) : null}
      {blocked && state.focusArea !== 'approval' ? (
        <Text color={theme.warn}>{`${glyphs.approval} approval pending · ctrl+y`}</Text>
      ) : null}
    </Box>
  );
}
