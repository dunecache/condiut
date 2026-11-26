import { SCREENS, type ScreenId } from '../store/state.js';

export function nextScreen(current: ScreenId, delta: number): ScreenId {
  const index = SCREENS.indexOf(current);
  const next = (index + delta + SCREENS.length) % SCREENS.length;
  return SCREENS[next] as ScreenId;
}

export function screenLabel(screen: ScreenId): string {
  return screen.charAt(0).toUpperCase() + screen.slice(1);
}
