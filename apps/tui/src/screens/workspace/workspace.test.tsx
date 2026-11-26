import { render } from 'ink-testing-library';
import { describe, expect, it } from 'vitest';
import { App } from '../../app/app.js';
import { TuiStore } from '../../store/store.js';
import type { ConduitEventEnvelope } from '@conduit/api';

const event = (
  type: string,
  payload: unknown,
  timestamp = '2026-01-01T00:00:00.000Z',
): ConduitEventEnvelope => ({ type, payload, timestamp });
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function fixtureStore(): TuiStore {
  const store = new TuiStore();
  store.consume(event('stream.text.delta', { text: 'hello' }, '1'));
  store.consume(
    event(
      'stream.toolcall.end',
      {
        toolCall: { id: 'call_1', name: 'fs.read', input: { path: 'a.txt' } },
      },
      '2',
    ),
  );
  store.consume(event('tool.call.completed', { tool: 'fs.read', ok: true }, '3'));
  return store;
}

describe('workspace screen', () => {
  it('renders an identical frame across two runs', async () => {
    const first = render(<App store={fixtureStore()} />);
    const second = render(<App store={fixtureStore()} />);
    await tick();
    expect(first.lastFrame()).toBe(second.lastFrame());
    first.unmount();
    second.unmount();
  });

  it('expands tool cards and bounds long output', async () => {
    const store = new TuiStore();
    store.consume(
      event(
        'stream.toolcall.end',
        {
          toolCall: { id: 'call_1', name: 'term.exec', input: {} },
        },
        '1',
      ),
    );
    store.consume(
      event(
        'tool.call.completed',
        {
          tool: 'term.exec',
          ok: true,
          output: Array.from({ length: 500 }, (_, i) => `line ${i}`).join('\n'),
        },
        '2',
      ),
    );
    const app = render(<App store={store} />);
    await tick();
    app.stdin.write('x');
    await tick();
    expect(app.lastFrame()).toContain('view in pager');
    app.unmount();
  });

  it('shows an approval prompt and timeout-denied toasts', async () => {
    const store = new TuiStore();
    store.consume(event('permission.request.raised', { requestId: 'appr_1', tool: 'fs.edit' }));
    const app = render(<App store={store} />);
    await tick();
    expect(app.lastFrame()).toContain('Approval required');
    store.consume(
      event('permission.request.resolved', { requestId: 'appr_1', decision: 'denied' }),
    );
    store.consume(event('permission.request.raised', { requestId: 'appr_2', tool: 'term.exec' }));
    store.consume(event('stream.error', { error: { message: 'approval timed out — denied' } }));
    await tick();
    expect(app.lastFrame()).toContain('approval timed out');
    app.unmount();
  });
});
