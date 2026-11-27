import { useState } from 'react';
import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import type { TuiState } from '../../store/state.js';
import type { TuiStore } from '../../store/store.js';
import { truncatePath } from '../../render/text.js';
import { glyphSet, theme } from '../../theme/tokens.js';
import { useListNavigation, type ListItem } from '../list.js';

interface WorkspaceItem extends ListItem {
  id: string;
  name: string;
  branch: string;
  path: string;
  dirty: boolean;
  conflict: string[];
}

export function WorkspacesScreen({
  state,
  store,
}: {
  state: TuiState;
  store: TuiStore;
}): React.JSX.Element {
  const [discardTarget, setDiscardTarget] = useState<string | undefined>(undefined);
  const [typedName, setTypedName] = useState('');
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const glyphs = glyphSet(state.settings.ascii);
  const raw = (state.data['workspaces'] ?? []) as Array<{
    id: string;
    name?: string;
    branch?: string;
    path?: string;
    dirty?: boolean;
    conflicts?: string[];
  }>;
  const items: WorkspaceItem[] = raw.map((workspace) => ({
    id: workspace.id,
    name: workspace.name ?? workspace.branch ?? workspace.id,
    branch: workspace.branch ?? 'detached',
    path: workspace.path ?? '',
    dirty: workspace.dirty === true,
    conflict: workspace.conflicts ?? [],
    text: `${workspace.name ?? ''} ${workspace.branch ?? ''} ${workspace.path ?? ''}`,
  }));
  const { visible, cursor, filter, filtering } = useListNavigation(store, 'workspaces', items, {
    onDiff: (item) => {
      const diff = (state.data['diffs'] ?? []).find(
        (entry) => (entry as { workspaceId?: string }).workspaceId === item.id,
      ) as { text?: string } | undefined;
      store.setDiff(diff?.text ?? `No cached diff for ${item.name}. Worktree cleanup is manual.`);
    },
    onCancel: (item) => {
      if (!item.dirty) return;
      setDiscardTarget(item.name); // dirty cleanup is refused; discarding needs the typed name
      setTypedName('');
    },
  });
  useInput((input, key) => {
    if (discardTarget === undefined) return;
    if (key.escape) {
      setDiscardTarget(undefined);
      return;
    }
    if (key.backspace || key.delete) {
      setTypedName((name) => name.slice(0, -1));
      return;
    }
    if (input.length === 1 && !key.ctrl) {
      const next = typedName + input;
      setTypedName(next);
      if (next === discardTarget) {
        setNotice('Discard is unavailable in this release — no merge or cleanup action is bound.');
        setDiscardTarget(undefined);
        setTypedName('');
      }
    }
  });

  return (
    <Box flexDirection="column" flexGrow={1}>
      <Text bold>
        {`Workspaces  `}
        <Text color={theme.muted}>{`${items.length} worktrees · detection only, no merge`}</Text>
      </Text>
      {filtering || filter.length > 0 ? (
        <Text color={theme.accent}>{`/ ${filter}${filtering ? glyphs.cursor : ''}`}</Text>
      ) : null}
      {visible.length === 0 ? <Text color={theme.muted}>No worktrees assigned yet.</Text> : null}
      {visible.map((item, index) => (
        <Box key={item.id} flexDirection="column">
          <Text color={index === cursor ? theme.accent : undefined}>
            {`${index === cursor ? glyphs.expanded : '  '} ${truncatePath(item.name, 24, state.settings.ascii)}  ${item.branch.slice(0, 18)}  ${item.dirty ? `${item.dirty ? '3 files' : ''}` : 'clean'}${item.conflict.length > 0 ? `  ${glyphs.approval} conflict` : ''}`}
          </Text>
          {index === cursor && item.conflict.length > 0 ? (
            <Text color={theme.warn}>{`shared files: ${item.conflict.join(', ')}`}</Text>
          ) : null}
        </Box>
      ))}
      {discardTarget !== undefined ? (
        <Text
          color={theme.warn}
        >{`Dirty cleanup refused · type "${discardTarget}" > ${typedName}${glyphs.cursor}`}</Text>
      ) : null}
      {notice !== undefined ? <Text color={theme.warn}>{notice}</Text> : null}
      <Text color={theme.muted}>{'A worktree is not a security sandbox.'}</Text>
    </Box>
  );
}
