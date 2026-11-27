import { useSyncExternalStore } from 'react';
import type { DesktopStore } from './store';
import type { DesktopState } from './state';

/** Read an immutable store snapshot; re-render only on batched store notifications. */
export function useDesktopStore(store: DesktopStore): DesktopState {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
