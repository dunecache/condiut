import { SCREENS, type ScreenId, type TuiState } from '../store/state.js';
import type { TuiStore } from '../store/store.js';

export interface CommandContext {
  store: TuiStore;
}

export interface CommandDef {
  id: string;
  label: string;
  category: 'navigation' | 'actions' | 'settings';
  key?: string;
  aliases?: string[];
  /** Palette dims unavailable commands and states why — never silently drops them. */
  available?(state: TuiState): boolean;
  unavailableReason?: string;
  run(ctx: CommandContext): void;
}

/** One source of truth for palette entries, keymap, and slash commands. */
export const COMMANDS: CommandDef[] = [
  {
    id: 'next-screen',
    label: 'Next screen',
    category: 'navigation',
    key: 'tab',
    run: ({ store }) => {
      const index = SCREENS.indexOf(store.getSnapshot().screen);
      store.setScreen(SCREENS[(index + 1) % SCREENS.length] as ScreenId);
    },
  },
  {
    id: 'prev-screen',
    label: 'Previous screen',
    category: 'navigation',
    key: 'shift+tab',
    run: ({ store }) => {
      const index = SCREENS.indexOf(store.getSnapshot().screen);
      store.setScreen(SCREENS[(index - 1 + SCREENS.length) % SCREENS.length] as ScreenId);
    },
  },
  {
    id: 'chat',
    label: 'Open chat',
    category: 'navigation',
    key: 'g c',
    aliases: ['/chat'],
    run: ({ store }) => store.setScreen('chat'),
  },
  {
    id: 'sessions',
    label: 'Open sessions',
    category: 'navigation',
    key: 's',
    aliases: ['/resume'],
    run: ({ store }) => store.setScreen('sessions'),
  },
  {
    id: 'tasks',
    label: 'Open tasks',
    category: 'navigation',
    key: 't',
    aliases: ['/tasks'],
    run: ({ store }) => store.setScreen('tasks'),
  },
  {
    id: 'workspaces',
    label: 'Open workspaces',
    category: 'navigation',
    key: 'w',
    aliases: ['/worktree'],
    run: ({ store }) => store.setScreen('workspaces'),
  },
  {
    id: 'settings',
    label: 'Open settings',
    category: 'navigation',
    key: ',',
    aliases: ['/settings'],
    run: ({ store }) => store.setScreen('settings'),
  },
  {
    id: 'palette',
    label: 'Open command palette',
    category: 'navigation',
    key: 'ctrl+k',
    run: ({ store }) => store.setOverlay('palette'),
  },
  {
    id: 'help',
    label: 'Show shortcuts',
    category: 'navigation',
    key: '?',
    aliases: ['/help'],
    run: ({ store }) => store.setOverlay('help'),
  },
  {
    id: 'toggle-rail',
    label: 'Toggle session rail',
    category: 'actions',
    key: 'ctrl+b',
    aliases: ['/rail'],
    run: ({ store }) => store.toggleRail(),
  },
  {
    id: 'rail-session',
    label: 'Rail: session tree',
    category: 'actions',
    run: ({ store }) => store.setRailMode('session'),
  },
  {
    id: 'rail-workspace',
    label: 'Rail: workspace',
    category: 'actions',
    run: ({ store }) => store.setRailMode('workspace'),
  },
  {
    id: 'rail-activity',
    label: 'Rail: activity',
    category: 'actions',
    run: ({ store }) => store.setRailMode('activity'),
  },
  {
    id: 'model',
    label: 'Switch model / connection',
    category: 'settings',
    key: 'm',
    aliases: ['/model'],
    run: ({ store }) => store.setOverlay('model'),
  },
  {
    id: 'agent',
    label: 'Switch agent',
    category: 'settings',
    key: '@',
    aliases: ['/agent'],
    run: ({ store }) => store.setOverlay('session'),
  },
  {
    id: 'new',
    label: 'New session',
    category: 'actions',
    key: 'n',
    aliases: ['/new'],
    run: () => undefined,
  },
  {
    id: 'cancel',
    label: 'Cancel focused run',
    category: 'actions',
    key: 'c',
    aliases: ['/cancel'],
    run: ({ store }) => store.cancelRun(),
  },
  {
    id: 'approve',
    label: 'Approve focused request',
    category: 'actions',
    run: ({ store }) => void store.decideApproval('approved'),
  },
  {
    id: 'deny',
    label: 'Deny focused request',
    category: 'actions',
    run: ({ store }) => void store.decideApproval('denied'),
  },
  {
    id: 'focus-approval',
    label: 'Focus pending approval',
    category: 'actions',
    key: 'ctrl+y',
    run: ({ store }) => store.focusApproval(),
  },
  {
    id: 'focus-transcript',
    label: 'Focus transcript',
    category: 'navigation',
    key: 'ctrl+o',
    run: ({ store }) => store.setFocusArea('transcript'),
  },
  {
    id: 'scroll-up',
    label: 'Scroll transcript up',
    category: 'navigation',
    key: 'pgup',
    run: ({ store }) => store.scrollBy(-10),
  },
  {
    id: 'scroll-down',
    label: 'Scroll transcript down',
    category: 'navigation',
    key: 'pgdn',
    run: ({ store }) => store.scrollBy(10),
  },
  {
    id: 'jump-bottom',
    label: 'Jump to latest and follow',
    category: 'navigation',
    key: 'end',
    run: ({ store }) => store.setFollow(true),
  },
  {
    id: 'close',
    label: 'Close overlay / back',
    category: 'navigation',
    run: ({ store }) => {
      const state = store.getSnapshot();
      if (state.overlay !== null) store.setOverlay(null);
      else if (state.focusedChildId !== undefined) store.focusChild(undefined);
      else store.setScreen('chat');
    },
  },
];

export function assertNoShortcutConflicts(commands: readonly CommandDef[] = COMMANDS): void {
  const seen = new Map<string, string>();
  for (const command of commands) {
    if (command.key === undefined) continue;
    const existing = seen.get(command.key);
    if (existing !== undefined)
      throw new Error(`shortcut conflict: ${command.key} used by ${existing} and ${command.id}`);
    seen.set(command.key, command.id);
  }
}

export function fuzzyFilter(commands: readonly CommandDef[], query: string): CommandDef[] {
  const needle = query.toLowerCase().replace(/^\//, '');
  if (needle.length === 0) return [...commands];
  return commands.filter((command) => {
    const haystack =
      `${command.label} ${command.id} ${(command.aliases ?? []).join(' ')}`.toLowerCase();
    let cursor = 0;
    for (const char of haystack) if (char === needle.charAt(cursor)) cursor += 1;
    return cursor === needle.length;
  });
}

export function findSlashCommand(text: string): CommandDef | undefined {
  const token = text.trim().split(/\s+/)[0]?.toLowerCase();
  return COMMANDS.find((command) => (command.aliases ?? []).includes(token ?? ''));
}

export function screenForCommandId(id: string): ScreenId | undefined {
  const map: Record<string, ScreenId> = {
    chat: 'chat',
    sessions: 'sessions',
    tasks: 'tasks',
    workspaces: 'workspaces',
    settings: 'settings',
  };
  return map[id];
}
