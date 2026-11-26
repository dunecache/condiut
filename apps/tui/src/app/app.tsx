import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { Box, Text, useApp, useInput, useStdout } from 'ink';
import type { TuiStore } from '../store/store.js';
import { screenLabel, nextScreen } from './router.js';
import { WorkspaceScreen } from '../screens/workspace/workspace-screen.js';
import { ManagementScreen } from '../screens/management-screen.js';
import { SettingsScreen } from '../screens/settings/settings-screen.js';
import { Toasts } from '../toasts/toasts.js';
import { CommandPalette } from '../palette/command-palette.js';
import { assertNoShortcutConflicts, type Command } from '../palette/palette.js';

export function App({ store }: { store: TuiStore }): React.JSX.Element {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { exit } = useApp();
  const { stdout } = useStdout();
  const terminal = stdout as NodeJS.WriteStream & { columns?: number; rows?: number };
  const width = terminal.columns ?? 80;
  const height = terminal.rows ?? 24;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const commands = useMemo<Command[]>(
    () => [
      {
        id: 'palette',
        label: 'Open command palette',
        key: 'ctrl+p',
        run: () => setPaletteOpen(true),
      },
      { id: 'help', label: 'Toggle help', key: '?', run: () => setHelpOpen((open) => !open) },
      {
        id: 'next',
        label: 'Next screen',
        key: 'tab',
        run: () => store.setScreen(nextScreen(state.screen, 1)),
      },
      { id: 'quit', label: 'Quit', key: 'q', run: () => exit() },
      {
        id: 'approve',
        label: 'Approve pending request',
        key: 'a',
        run: () => {
          const pending = state.approvals.find((item) => item.status === 'pending');
          if (pending !== undefined) void store.resolveApproval(pending.id, 'approved');
        },
      },
      {
        id: 'deny',
        label: 'Deny pending request',
        key: 'd',
        run: () => {
          const pending = state.approvals.find((item) => item.status === 'pending');
          if (pending !== undefined) void store.resolveApproval(pending.id, 'denied');
        },
      },
      { id: 'cancel', label: 'Cancel current run', key: 'c', run: () => store.cancelRun() },
    ],
    [store, state.screen, state.approvals, exit],
  );

  assertNoShortcutConflicts(commands);

  useInput((input, key) => {
    if (paletteOpen || helpOpen) return;
    const command = commands.find((candidate) => {
      if (candidate.key === 'ctrl+p') return key.ctrl && input === 'p';
      if (candidate.key === 'tab') return key.tab;
      return !key.ctrl && input === candidate.key;
    });
    command?.run();
  });

  const screen = state.screen;
  return (
    <Box flexDirection="column" width={width} height={height}>
      <Box justifyContent="space-between">
        <Text bold>{screenLabel(screen)}</Text>
        <Text
          dimColor
        >{`run=${state.runState} · approvals=${state.approvals.filter((a) => a.status === 'pending').length} · toasts=${state.toasts.length}`}</Text>
      </Box>
      <Box flexGrow={1} flexDirection="column">
        {screen === 'workspace' ? (
          <WorkspaceScreen state={state} />
        ) : screen === 'settings' ? (
          <SettingsScreen state={state} store={store} />
        ) : (
          <ManagementScreen screen={screen} state={state} />
        )}
      </Box>
      {paletteOpen ? (
        <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />
      ) : null}
      {helpOpen ? (
        <Box flexDirection="column" borderStyle="round">
          <Text bold>Shortcuts</Text>
          {commands.map((command) => (
            <Text key={command.id}>{`${command.key ?? ''}  ${command.label}`}</Text>
          ))}
        </Box>
      ) : null}
      <Toasts state={state} />
    </Box>
  );
}
