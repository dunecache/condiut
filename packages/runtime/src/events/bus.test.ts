import { createId } from '@conduit/shared';
import { describe, expect, it } from 'vitest';
import { EventBus } from './bus.js';

const sessionId = createId('session');

describe('typed event bus', () => {
  it('delivers in publish order under concurrent publishers', async () => {
    const bus = new EventBus();
    const expected: number[] = [];
    const received: number[] = [];

    const reader = (async () => {
      for await (const event of bus.stream('stream.delta')) {
        received.push(Number(event.payload.delta));
        if (received.length === 100) break;
      }
    })();

    const publishers = Array.from({ length: 10 }, async (_, p) => {
      for (let i = 0; i < 10; i += 1) {
        const n = p * 10 + i;
        expected.push(n);
        bus.publish('stream.delta', { sessionId, delta: String(n) });
        await Promise.resolve();
      }
    });

    await Promise.all([...publishers, reader]);
    expect(received).toEqual(expected);
  });

  it('bounds a slow consumer to the configured buffer (10k events)', async () => {
    const bus = new EventBus();
    const subscriber = bus.subscribe('stream.delta', { capacity: 8 });
    for (let i = 0; i < 10_000; i += 1) {
      bus.publish('stream.delta', { sessionId, delta: String(i) });
    }
    expect(subscriber.pending).toBe(8);
    const retained: string[] = [];
    for await (const event of subscriber) {
      retained.push(event.payload.delta);
      if (retained.length === 8) break;
    }
    expect(retained).toEqual(['9992', '9993', '9994', '9995', '9996', '9997', '9998', '9999']);
    await bus.dispose();
  });

  it('coalesces deltas into one batch inside the window', async () => {
    const bus = new EventBus();
    const iterator = bus.batch('stream.delta', 50);
    const firstBatch = iterator.next();
    for (let i = 0; i < 5; i += 1) {
      bus.publish('stream.delta', { sessionId, delta: String(i) });
    }
    const first = await firstBatch;
    expect(first.done).toBe(false);
    expect(first.value).toHaveLength(5);
    await iterator.return?.({ value: undefined, done: true });
    await bus.dispose();
  });

  it('flushes and closes subscribers on dispose', async () => {
    const bus = new EventBus();
    const subscriber = bus.subscribe('session.created', { capacity: 10 });
    bus.publish('session.created', { sessionId, agentId: createId('agent') });
    await bus.dispose();
    const events = [];
    for await (const event of subscriber) events.push(event);
    expect(events).toHaveLength(1);
  });
});
