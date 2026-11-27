import { useEffect, useReducer, useRef } from 'react';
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
import { SessionRail } from '../components/session-rail.js';
import { matchKey } from '../commands/keymap.js';
import { CommandPalette } from '../overlays/command-palette.js';
import { ModelPicker } from '../overlays/model-picker.js';
import { SessionPicker } from '../overlays/session-picker.js';
import { Help } from '../overlays/help.js';
import { DiffViewer } from '../overlays/diff-viewer.js';
import { theme, glyphSet } from '../theme/tokens.js';

/** The frame is a projection of store state; all execution state stays behind the API boundary. */
export function App({ store }: { store: TuiStore }): React.JSX.Element {
  const state = store.getSnapshot();
  const { exit } = useApp();
  const { stdout } = useStdout();
  const terminal = stdout as NodeJS.WriteStream & { columns?: number; rows?: number };
  const lastCtrlC = useRef(0);

  const [, force] = useReducer((value: number) => value + 1, 0);
  useEffect(() => store.subscribe(force), [store]);
  useEffect(() => {
    void store.loadInitial();
  }, [store]);
  useEffect(() => {
    if (store.isViewportLocked()) return;
    const sync = (): void => store.setViewport(terminal.columns ?? 80, terminal.rows ?? 24);
    sync();
    terminal.on('resize', sync);
    return () => {
      terminal.off('resize', sync);
    };
  }, [store, terminal]);

  useInput((input, key) => {
    const snapshot = store.getSnapshot();

    if (key.ctrl && input === 'c') {
      const now = Date.now();
      if (now - lastCtrlC.current < 2000) {
        exit();
        return;
      }
      lastCtrlC.current = now;
      if (snapshot.prompt.length > 0) store.setPrompt('');
      else store.cancelRun();
      return;
    }
    if (key.ctrl && input === 'k') {
      store.setOverlay(snapshot.overlay === 'palette' ? null : 'palette');
      return;
    }
    if (key.ctrl && input === 'b') {
      store.toggleRail();
      return;
    }
    if (key.ctrl && input === 'y') {
      store.focusApproval();
      return;
    }
    if (key.ctrl && input === 'o') {
      store.setFocusArea('transcript');
      return;
    }
    if (snapshot.overlay !== null) {
      if (key.escape || input === '\u001b') store.setOverlay(null);
      return;
    }
    if (key.escape || input === '\u001b') {
      if (snapshot.screen !== 'chat' || snapshot.overlay !== null) {
        store.setScreen('chat');
      } else if (snapshot.focusArea === 'approval') store.setFocusArea('transcript');
      else if (snapshot.focusArea === 'transcript') store.setFocusArea('composer');
      else if (snapshot.prompt.length === 0) store.cancelRun();
      return;
    }
    if (snapshot.focusArea === 'composer') {
      if (snapshot.prompt.length === 0 && input === '?') {
        store.setOverlay('help');
        return;
      }
      // Tab only navigates with an empty composer; otherwise the composer owns it for completion.
      if (key.tab && snapshot.prompt.length === 0) {
        const index = SCREENS.indexOf(snapshot.screen);
        const offset = key.shift ? -1 : 1;
        store.setScreen(
          SCREENS[(index + offset + SCREENS.length) % SCREENS.length] as (typeof SCREENS)[number],
        );
      }
      return;
    }
    const command = matchKey({
      input,
      ctrl: key.ctrl,
      shift: key.shift,
      tab: key.tab,
      escape: key.escape,
      pageUp: key.pageUp,
      pageDown: key.pageDown,
      end: key.end,
    });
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
      <Help state={state} />
    ) : state.overlay === 'diff' ? (
      <DiffViewer text={state.diffText ?? ''} />
    ) : state.overlay === 'rail' ? (
      <SessionRail state={state} />
    ) : null;

  return (
    <Box flexDirection="column" width={state.viewport.width} height={state.viewport.height}>
      <Box justifyContent="space-between">
        <Text color={theme.accent}>{`${glyphSet(state.settings.ascii).assistant} conduit · ${
          state.focusedSessionId?.slice(0, 14) ?? 'local'
        }`}</Text>
        {state.viewport.width >= 60 ? (
          <Text color={theme.muted}>
            {SCREENS.map((screen) => (screen === state.screen ? `[${screen}]` : screen)).join('  ')}
          </Text>
        ) : null}
        {state.viewport.width >= 100 ? (
          <Text color={theme.muted}>
            {`${state.children.filter((child) => child.state === 'running').length} agents`}
          </Text>
        ) : null}
      </Box>
      {overlay !== null ? (
        <Box flexGrow={1} justifyContent="center" alignItems="center">
          {overlay}
          {state.approvals.some((item) => item.status === 'pending') ? (
            <Text
              color={theme.warn}
            >{`${glyphSet(state.settings.ascii).approval} approval pending · ctrl+y`}</Text>
          ) : null}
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
      <Box borderTop borderColor={theme.faint}>
        <StatusLine state={state} />
      </Box>
      {state.viewport.width >= 60 ? (
        <Text color={theme.faint}>{'ctrl+k palette · tab screens · ? help'}</Text>
      ) : null}
    </Box>
  );
}
