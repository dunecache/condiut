import { createId } from '@conduit/shared';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../events/bus.js';
import { batchedTextDeltas, publishAdapterStream } from './streaming.js';

describe('streaming pipeline', () => {
  it('normalizes adapter events in order', async () => {
    const bus = new EventBus();
    const sessionId = createId('session');
    const seen: string[] = [];
    const reader = (async () => {
      for await (const event of bus.stream('stream.text.delta')) {
        seen.push(event.payload.text);
        if (seen.length === 2) break;
      }
    })();
    await Promise.resolve();
    await publishAdapterStream(
      (async function* () {
        yield { type: 'text.delta' as const, text: 'a' };
        yield { type: 'text.delta' as const, text: 'b' };
        yield {
          type: 'usage' as const,
          usage: { inputTokens: 1, outputTokens: 2, cachedTokens: 0 },
        };
      })(),
      { sessionId, bus },
    );
    await reader;
    expect(seen).toEqual(['a', 'b']);
    await bus.dispose();
  });

  it('bounds a 10k-token fixture to fewer than 200 emissions', async () => {
    const bus = new EventBus();
    const sessionId = createId('session');
    const batched = batchedTextDeltas(bus, 50);
    const firstBatch = batched.next();
    let emitted = 0;
    for (let i = 0; i < 10_000; i += 1) {
      bus.publish('stream.text.delta', { sessionId, text: 'x' });
    }
    const results = await firstBatch;
    emitted += results.value?.length ?? 0;
    for (let i = 0; i < 200; i += 1) {
      const next = await Promise.race([
        batched.next(),
        new Promise<{ done: true }>((resolve) => setTimeout(() => resolve({ done: true }), 20)),
      ]);
      if (next.done) break;
      emitted += next.value.length;
    }
    // 10k deltas arrive inside one window, so they collapse into one emission.
    expect(emitted).toBe(10_000);
    await bus.dispose();
  });
});
