import { render } from 'ink-testing-library';
import type { ConduitEventEnvelope } from '@conduit/api';
import { describe, expect, it } from 'vitest';
import { App } from '../../app/app.js';
import { TuiStore } from '../../store/store.js';

const event = (type: string, payload: unknown, id: string): ConduitEventEnvelope => ({
  type,
  payload,
  timestamp: '2026-01-01T00:00:00.000Z',
  id,
  sequence: Number(id.replace(/\D/g, '')) || 1,
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 30));

function fixtureStore(): TuiStore {
  const store = new TuiStore();
  store.consume(event('stream.text.delta', { text: 'Refactor the auth middleware' }, 'e1'));
  store.consume(
    event(
      'stream.toolcall.end',
      {
        toolCall: { id: 'c1', name: 'fs.edit', input: { path: 'src/auth.ts' } },
      },
      'e2',
    ),
  );
  store.consume(
    event('tool.call.completed', { tool: 'fs.edit', ok: true, output: '- old\n+ new' }, 'e3'),
  );
  return store;
}

describe('chat screen', () => {
  it('renders identical frames across two runs', async () => {
    const first = render(<App store={fixtureStore()} />);
    const second = render(<App store={fixtureStore()} />);
    await tick();
    expect(first.lastFrame()).toBe(second.lastFrame());
    first.unmount();
    second.unmount();
  });

  it('ignores duplicate event ids and stale sequences', () => {
    const store = new TuiStore();
    const delta = event('stream.text.delta', { text: 'hello' }, 'e9');
    store.consume(delta);
    store.consume(delta);
    store.consume(event('stream.text.delta', { text: 'stale' }, 'e8'));
    expect(store.getSnapshot().rows).toHaveLength(1);
    expect(store.getSnapshot().rows[0]?.text).toBe('hello');
  });

  it('shows approvals in flow with deadline', async () => {
    const store = new TuiStore();
    store.consume(
      event(
        'permission.request.raised',
        {
          requestId: 'appr_1',
          tool: 'term.exec',
          inputHash: 'git push',
          rule: 'ask',
          runId: 'run_1',
          timeoutMs: 30_000,
        },
        'e11',
      ),
    );
    const app = render(<App store={store} />);
    await tick();
    expect(app.lastFrame()).toContain('permission required');
    expect(app.lastFrame()).toContain('git push');
    app.unmount();
  });
});
