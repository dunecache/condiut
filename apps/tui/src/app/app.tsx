import { useEffect, useReducer } from 'react';
import type * as React from 'react';
import { Box, Text, useApp, useInput, useStdout } from 'ink';
import type { TuiStore } from '../store/store.js';
import { SCREENS } from '../store/state.js';
import { ChatScreen } from '../screens/chat/chat-screen.js';
import { SessionsScreen } from '../screens/sessions/sessions-screen.js';
import { TasksScreen } from '../screens/tasks/tasks-screen.js';
import { WorkspacesScreen } from '../screens/workspaces/workspaces-screen.js';
import { SettingsScreen } from '../screens/settings/settings-screen.js';
import { StatusLine } from '../components/status-line.js';
import { matchKey } from '../commands/keymap.js';
import { CommandPalette } from '../overlays/command-palette.js';
import { ModelPicker } from '../overlays/model-picker.js';
import { SessionPicker } from '../overlays/session-picker.js';
import { Help } from '../overlays/help.js';
import { DiffViewer } from '../overlays/diff-viewer.js';
import { theme } from '../theme/tokens.js';

export function App({ store }: { store: TuiStore }): React.JSX.Element {
  const state = store.getSnapshot();
  const { exit } = useApp();
  const { stdout } = useStdout();
  const terminal = stdout as NodeJS.WriteStream & { columns?: number; rows?: number };
  const width = terminal.columns ?? 80;
  const height = terminal.rows ?? 24;

  // Re-render on every store notification while keeping React out of runtime state.
  const [, force] = useReducer((value: number) => value + 1, 0);
  useEffect(() => store.subscribe(force), [store]);
  useEffect(() => {
    void store.loadInitial();
  }, [store]);

  useInput((input, key) => {
    if (state.overlay !== null) {
      if (input === '\u001b' || key.escape) {
        store.setOverlay(null);
        return;
      }
      return;
    }
    if (state.promptFocus) return;
    if (key.ctrl && input === 'c') {
      exit();
      return;
    }
    if (input === 'q') {
      exit();
      return;
    }
    const command = matchKey({
      input,
      ctrl: key.ctrl,
      shift: key.shift,
      tab: key.tab,
      escape: key.escape,
    });
    if (command?.id === 'esc') return; // overlay/close handled by overlays
    command?.run({ store });
  });

  const overlay =
    state.overlay === 'palette' ? (
      <CommandPalette store={store} />
    ) : state.overlay === 'model' ? (
      <ModelPicker state={state} store={store} />
    ) : state.overlay === 'session' ? (
      <SessionPicker state={state} store={store} />
    ) : state.overlay === 'help' ? (
      <Help />
    ) : state.overlay === 'diff' ? (
      <DiffViewer text={state.diffText ?? ''} />
    ) : null;

  return (
    <Box flexDirection="column" width={width} height={height}>
      <Box justifyContent="space-between">
        <Text color={theme.accent}>◈ conduit</Text>
        <Text color={theme.muted}>
          {SCREENS.map((screen) => (screen === state.screen ? `[${screen}]` : screen)).join('  ')}
        </Text>
        <Text
          color={theme.muted}
        >{`${state.children.filter((child) => child.state === 'running').length} agents`}</Text>
      </Box>
      {overlay !== null ? (
        <Box flexGrow={1} justifyContent="center" alignItems="center">
          {overlay}
        </Box>
      ) : (
        <Box flexGrow={1} flexDirection="column">
          {state.screen === 'chat' ? (
            <ChatScreen state={state} store={store} />
          ) : state.screen === 'sessions' ? (
            <SessionsScreen state={state} store={store} />
          ) : state.screen === 'tasks' ? (
            <TasksScreen state={state} store={store} />
          ) : state.screen === 'workspaces' ? (
            <WorkspacesScreen state={state} store={store} />
          ) : (
            <SettingsScreen state={state} store={store} />
          )}
        </Box>
      )}
      <Box borderTop borderColor={theme.border}>
        <StatusLine state={state} />
      </Box>
      <Text color={theme.muted}>{'tab screens  ctrl+p commands  ? help  q quit'}</Text>
    </Box>
  );
}
