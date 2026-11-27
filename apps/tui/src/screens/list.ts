import { useState } from 'react';
import { useInput } from 'ink';
import type { TuiStore } from '../store/store.js';

export interface ListItem {
  id: string;
  text: string;
}

export interface ListHandlers<T extends ListItem> {
  onOpen?(item: T, index: number): void;
  onCancel?(item: T, index: number): void;
  onDiff?(item: T, index: number): void;
}

/**
 * The one list pattern shared by every management screen: ↑↓/jk, enter, `/` filter, `esc` back,
 * `?` help. Cursor and filter live in the store so they survive screen switches.
 */
export function useListNavigation<T extends ListItem>(
  store: TuiStore,
  screen: string,
  items: T[],
  handlers: ListHandlers<T> = {},
): { visible: T[]; cursor: number; filter: string; filtering: boolean } {
  const [filtering, setFiltering] = useState(false);
  const state = store.getSnapshot();
  const filter = state.filters[screen] ?? '';
  const needle = filter.toLowerCase();
  const visible =
    needle.length === 0 ? items : items.filter((item) => item.text.toLowerCase().includes(needle));
  const cursor = Math.min(state.selection[screen] ?? 0, Math.max(0, visible.length - 1));

  useInput((input, key) => {
    const current = store.getSnapshot();
    if (current.overlay !== null) return;
    if (filtering) {
      if (key.escape) {
        setFiltering(false);
        store.setFilter(screen, '');
      } else if (key.return) {
        setFiltering(false);
      } else if (key.backspace || key.delete) {
        store.setFilter(screen, filter.slice(0, -1));
      } else if (input.length === 1 && !key.ctrl) {
        store.setFilter(screen, filter + input);
      }
      return;
    }
    if (key.downArrow || input === 'j') {
      store.setSelection(screen, Math.min(cursor + 1, visible.length - 1));
      return;
    }
    if (key.upArrow || input === 'k') {
      store.setSelection(screen, Math.max(cursor - 1, 0));
      return;
    }
    if (input === '/') {
      setFiltering(true);
      store.setFilter(screen, '');
      return;
    }
    if (input === '?') {
      store.setOverlay('help');
      return;
    }
    if (key.escape) {
      store.setScreen('chat');
      return;
    }
    if (key.return) {
      const item = visible[cursor];
      if (item !== undefined) handlers.onOpen?.(item, cursor);
      return;
    }
    if (input === 'c') {
      const item = visible[cursor];
      if (item !== undefined) handlers.onCancel?.(item, cursor);
    }
    if (input === 'd') {
      const item = visible[cursor];
      if (item !== undefined) handlers.onDiff?.(item, cursor);
    }
  });

  return { visible, cursor, filter, filtering };
}
