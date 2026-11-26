import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { TuiStore } from './store.js';
import { loadSettings, saveSettings } from './settings.js';
import type { ConduitEventEnvelope } from '@conduit/api';

const event = (
  type: string,
  payload: unknown,
  timestamp = '2026-01-01T00:00:00.000Z',
): ConduitEventEnvelope => ({ type, payload, timestamp });

describe('TUI store projection', () => {
  it('is idempotent for duplicate event objects', () => {
    const store = new TuiStore();
    const delta = event('stream.text.delta', { text: 'hello' });
    store.consume(delta);
    store.consume(delta);
    expect(store.getSnapshot().rows).toHaveLength(1);
    expect(store.getSnapshot().rows[0]?.text).toBe('hello');
  });

  it('batches notifications into one render per microtask burst', async () => {
    const store = new TuiStore();
    const listener = vi.fn();
    store.subscribe(listener);
    for (let i = 0; i < 1000; i += 1)
      store.consume(event('stream.text.delta', { text: 'x' }, `${i}`));
    await Promise.resolve();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('records toasts and run state from events', async () => {
    const store = new TuiStore();
    store.consume(event('run.state.changed', { state: 'WAITING_FOR_APPROVAL' }));
    store.consume(event('stream.error', { error: { message: 'provider failed' } }));
    await Promise.resolve();
    expect(store.getSnapshot().runState).toBe('WAITING_FOR_APPROVAL');
    expect(
      store
        .getSnapshot()
        .rows.some((row) => row.kind === 'error' && row.text === 'provider failed'),
    ).toBe(true);
  });
});

describe('settings persistence', () => {
  it('survives a fresh load', () => {
    const dir = mkdtempSync(join(tmpdir(), 'conduit-tui-settings-'));
    const previous = process.env['CONDUIT_TUI_DIR'];
    process.env['CONDUIT_TUI_DIR'] = dir;
    try {
      saveSettings({ theme: 'light', budgetWarning: 123 });
      expect(loadSettings()).toEqual({ theme: 'light', budgetWarning: 123 });
    } finally {
      if (previous === undefined) delete process.env['CONDUIT_TUI_DIR'];
      else process.env['CONDUIT_TUI_DIR'] = previous;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
