import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from 'ink-testing-library';
import type { ConduitEventEnvelope } from '@conduit/api';
import { describe, expect, it, vi } from 'vitest';
import { App } from './app.js';
import { TuiStore } from '../store/store.js';

const event = (type: string, payload: unknown, id: string): ConduitEventEnvelope => ({
  type,
  payload,
  timestamp: '2026-01-01T00:00:00.000Z',
  id,
  sequence: Number(id.replace(/\D/g, '')) || 1,
});
const tick = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 30));

describe('TUI reference acceptance checklist', () => {
  it('is usable at 40, 80 and 120 columns', async () => {
    for (const width of [40, 80, 120]) {
      const store = new TuiStore();
      store.lockViewport(width, 24);
      const app = render(<App store={store} />);
      await tick();
      const frame = app.lastFrame();
      expect(frame).toContain('conduit · chat');
      if (width === 40) expect(frame).not.toContain('[chat]'); // compact header
      if (width === 120) expect(frame).toContain('SESSION'); // docked right rail
      app.unmount();
    }
  });

  it('renders ASCII glyphs when ASCII mode is enabled', async () => {
    const store = new TuiStore();
    store.updateSettings({ ascii: true });
    store.lockViewport(80, 24);
    const app = render(<App store={store} />);
    await tick();
    expect(app.lastFrame()).toContain('* conduit');
    expect(app.lastFrame()).toContain('> _');
    app.unmount();
  });

  it('never approves from keystrokes typed during an incoming approval', async () => {
    const store = new TuiStore();
    store.lockViewport(80, 24);
    const resolve = vi.spyOn(store, 'resolveApproval').mockResolvedValue(undefined);
    store.consume(
      event(
        'permission.request.raised',
        {
          requestId: 'appr_1',
          tool: 'term.exec',
          inputHash: 'pnpm add x',
          rule: 'ask',
          runId: 'run_1',
        },
        'e1',
      ),
    );
    const app = render(<App store={store} />);
    await tick();
    store.setPromptFocus(true);
    app.stdin.write('a');
    await tick();
    expect(resolve).not.toHaveBeenCalled();
    expect(store.getSnapshot().prompt).toBe('a');
    expect(store.getSnapshot().approvals[0]?.status).toBe('pending');
    app.unmount();
  });

  it('keeps the draft across screen switches, overlays and resize', () => {
    const store = new TuiStore();
    store.setPrompt('unfinished thought');
    store.setScreen('settings');
    store.setOverlay('palette');
    store.lockViewport(40, 20);
    expect(store.getSnapshot().prompt).toBe('unfinished thought');
  });

  it('does not duplicate rows on replayed events', () => {
    const store = new TuiStore();
    const delta = event('stream.text.delta', { text: 'hello' }, 'e7');
    store.consume(delta);
    store.consume(delta);
    store.consume(event('stream.text.delta', { text: 'stale' }, 'e6'));
    expect(store.getSnapshot().rows).toHaveLength(1);
    expect(store.getSnapshot().rows[0]?.text).toBe('hello');
  });

  it('renders tool output containing escape codes as inert text', async () => {
    const store = new TuiStore();
    store.lockViewport(80, 24);
    store.consume(
      event('stream.toolcall.end', { toolCall: { id: 'c1', name: 'term.exec', input: {} } }, 'e1'),
    );
    store.consume(
      event(
        'tool.call.completed',
        { tool: 'term.exec', ok: true, output: '\u001b[2J\u001b]0;pwn\u0007safe output' },
        'e2',
      ),
    );
    const app = render(<App store={store} />);
    await tick();
    const row = store.getSnapshot().rows.find((item) => item.kind === 'tool');
    expect(row?.output).toBe('safe output');
    expect(app.lastFrame()).not.toContain('\u001b');
    app.unmount();
  });

  it('imports only @conduit/api across package boundaries', () => {
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) files.push(path);
      }
    };
    walk(fileURLToPath(new URL('..', import.meta.url)));
    const foreign = files.flatMap((file) => {
      const source = readFileSync(file, 'utf8');
      return Array.from(source.matchAll(/from '(@conduit\/[^']+)'/g), (match) => match[1] as string)
        .filter((name) => name !== '@conduit/api' && name !== '@conduit/tui')
        .map((name) => `${file}: ${name}`);
    });
    expect(foreign).toEqual([]);
  });
});
