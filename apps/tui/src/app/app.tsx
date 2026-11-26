import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type * as React from 'react';
import { Box, Text, useApp, useInput, useStdout } from 'ink';
import type { TuiStore } from '../store/store.js';
import { screenLabel, nextScreen } from './router.js';
import { WorkspaceScreen } from '../screens/workspace/workspace-screen.js';
import { ManagementScreen } from '../screens/management-screen.js';
import { SettingsScreen } from '../screens/settings/settings-screen.js';
import { Toasts } from '../toasts/toasts.js';
import { CommandPalette } from '../palette/command-palette.js';
import { assertNoShortcutConflicts, type Command } from '../palette/palette.js';
import { SCREENS } from '../store/state.js';

export function App({ store }: { store: TuiStore }): React.JSX.Element {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { exit } = useApp();
  const { stdout } = useStdout();
  const terminal = stdout as NodeJS.WriteStream & { columns?: number; rows?: number };
  const width = terminal.columns ?? 80;
  const height = terminal.rows ?? 24;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    void store.loadInitial();
  }, [store]);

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
      {
        id: 'prev',
        label: 'Previous screen',
        key: 'shift+tab',
        run: () => store.setScreen(nextScreen(state.screen, -1)),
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
    if (paletteOpen || helpOpen || state.promptFocus) return;
    const command = commands.find((candidate) => {
      if (candidate.key === 'ctrl+p') return key.ctrl && input === 'p';
      if (candidate.key === 'tab') return key.tab;
      if (candidate.key === 'shift+tab') return key.shift && key.tab;
      return !key.ctrl && !key.shift && input === candidate.key;
    });
    command?.run();
  });

  const sidebarVisible = width >= 90;
  const contextVisible = width >= 120;
  const pending = state.approvals.filter((item) => item.status === 'pending').length;
  const sessions = (state.data['sessions'] ?? []) as Array<{ id: string; label?: string }>;
  const agents = (state.data['agents'] ?? []) as Array<{ id: string; name: string }>;

  return (
    <Box flexDirection="column" width={width} height={height}>
      <Box borderStyle="round" borderColor="cyan" paddingX={1}>
        <Text bold color="cyan">
          conduit
        </Text>
        <Text> </Text>
        <Text>
          {SCREENS.map((screen) => (screen === state.screen ? `[${screen}]` : screen)).join(' ')}
        </Text>
        <Text> </Text>
        <Text dimColor>{`run=${state.runState} approvals=${pending}`}</Text>
      </Box>

      <Box flexDirection="row" flexGrow={1}>
        {sidebarVisible ? (
          <Box
            width={26}
            flexDirection="column"
            borderStyle="round"
            borderColor="gray"
            paddingX={1}
          >
            <Text bold>SESSIONS</Text>
            {sessions.slice(-8).map((session) => (
              <Text
                key={session.id}
                dimColor
              >{`- ${session.label ?? session.id.slice(0, 14)}`}</Text>
            ))}
            {sessions.length === 0 ? <Text dimColor>none yet</Text> : null}
            <Text bold>AGENTS</Text>
            {agents.slice(0, 8).map((agent) => (
              <Text key={agent.id} color={state.selectedAgentId === agent.id ? 'cyan' : undefined}>
                {state.selectedAgentId === agent.id ? `> ${agent.name}` : `  ${agent.name}`}
              </Text>
            ))}
            {agents.length === 0 ? <Text dimColor>no agents configured</Text> : null}
          </Box>
        ) : null}

        <Box
          flexGrow={1}
          flexDirection="column"
          borderStyle="round"
          borderColor="gray"
          paddingX={1}
        >
          {paletteOpen ? (
            <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />
          ) : helpOpen ? (
            <Box flexDirection="column" borderStyle="round" borderColor="cyan">
              <Text bold>Shortcuts</Text>
              {commands.map((command) => (
                <Text key={command.id}>{`${command.key ?? ''}  ${command.label}`}</Text>
              ))}
            </Box>
          ) : (
            <>
              <Text bold>{screenLabel(state.screen)}</Text>
              {state.screen === 'workspace' ? (
                <WorkspaceScreen state={state} store={store} />
              ) : state.screen === 'settings' ? (
                <SettingsScreen state={state} store={store} />
              ) : (
                <ManagementScreen screen={state.screen} state={state} />
              )}
            </>
          )}
        </Box>

        {contextVisible ? (
          <Box
            width={30}
            flexDirection="column"
            borderStyle="round"
            borderColor="gray"
            paddingX={1}
          >
            <Text bold>CONTEXT</Text>
            <Text>{`run: ${state.runState}`}</Text>
            <Text>{`tokens: ${state.usage.inputTokens}/${state.usage.outputTokens}`}</Text>
            <Text>{`requests: ${state.usage.requests}`}</Text>
            <Text>{`approvals: ${pending}`}</Text>
            <Text bold>TOOLS</Text>
            {state.tools.slice(-5).map((tool) => (
              <Text key={tool.id} dimColor>{`- ${tool.tool}`}</Text>
            ))}
            {state.tools.length === 0 ? <Text dimColor>none</Text> : null}
            <Toasts state={state} />
          </Box>
        ) : null}
      </Box>

      <Box borderStyle="round" borderColor="gray" paddingX={1}>
        <Text dimColor>
          {
            'tab screens · ctrl+p commands · ? help · i prompt · x tool · a/d approve · c cancel · q quit'
          }
        </Text>
      </Box>
      {contextVisible ? null : <Toasts state={state} />}
    </Box>
  );
}
