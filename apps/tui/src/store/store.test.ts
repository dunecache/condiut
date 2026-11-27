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

  it('strips escape sequences out of untrusted event payloads', () => {
    const store = new TuiStore();
    store.consume(event('stream.text.delta', { text: 'ok\u001b[2J\u001b]0;title\u0007' }));
    store.consume(
      event('stream.toolcall.end', {
        toolCall: { id: 'c1', name: 'term.exec', input: {} },
      }),
    );
    store.consume(
      event('tool.call.completed', { tool: 'term.exec', ok: true, output: 'x\u0007\n\u001b[31my' }),
    );
    const rows = store.getSnapshot().rows;
    expect(rows[0]?.text).toBe('ok');
    expect(rows.find((row) => row.kind === 'tool')?.output).toBe('x\ny');
  });

  it('keeps the draft across screen switches, overlays, disconnects and resizes', () => {
    const store = new TuiStore();
    store.setPrompt('half-written answer');
    store.setPromptFocus(true);
    store.setScreen('settings');
    store.setOverlay('palette');
    store.setViewport(40, 18);
    expect(store.getSnapshot().prompt).toBe('half-written answer');
    expect(store.getSnapshot().promptFocus).toBe(true);
  });

  it('ignores approval decisions while typing or when the composer has focus', async () => {
    const store = new TuiStore();
    store.consume(
      event('permission.request.raised', {
        requestId: 'appr_1',
        tool: 'term.exec',
        inputHash: 'rm -rf /',
        rule: 'ask',
        runId: 'run_1',
      }),
    );
    store.setPromptFocus(true);
    expect(await store.decideApproval('approved')).toBe(false);
    store.setPromptFocus(false);
    store.noteTyping();
    expect(await store.decideApproval('approved')).toBe(false);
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
      saveSettings({ theme: 'light', budgetWarning: 123, ascii: false });
      expect(loadSettings()).toEqual({ theme: 'light', budgetWarning: 123, ascii: false });
    } finally {
      if (previous === undefined) delete process.env['CONDUIT_TUI_DIR'];
      else process.env['CONDUIT_TUI_DIR'] = previous;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
