import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Settings } from './state.js';

const DEFAULT_SETTINGS: Settings = { theme: 'dark', budgetWarning: 0, ascii: false };

function settingsPath(): string {
  return join(
    process.env['CONDUIT_TUI_DIR'] ?? join(process.env['HOME'] ?? '/tmp', '.conduit'),
    'tui-settings.json',
  );
}

export function loadSettings(): Settings {
  const path = settingsPath();
  if (!existsSync(path)) return DEFAULT_SETTINGS;
  try {
    return {
      ...DEFAULT_SETTINGS,
      ...(JSON.parse(readFileSync(path, 'utf8')) as Partial<Settings>),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings): void {
  const path = settingsPath();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(settings), 'utf8');
}
