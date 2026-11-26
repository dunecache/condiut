import type { SessionId } from '@conduit/shared';
import { EventBus } from '../events/bus.js';
import type { AdapterStreamEvent } from './adapter.js';

export interface StreamContext {
  sessionId: string;
  connectionId?: string;
  bus: EventBus;
}

/** Normalize adapter deltas into ordered `stream.*` events on the typed bus. */
export async function publishAdapterStream(
  events: AsyncIterable<AdapterStreamEvent>,
  context: StreamContext,
): Promise<void> {
  const sessionId = context.sessionId as SessionId;
  for await (const event of events) {
    switch (event.type) {
      case 'text.delta':
        context.bus.publish('stream.text.delta', { sessionId, text: event.text });
        break;
      case 'toolcall.delta':
        context.bus.publish('stream.toolcall.delta', {
          sessionId,
          id: event.id,
          argumentsDelta: event.argumentsDelta,
        });
        break;
      case 'toolcall.end':
        context.bus.publish('stream.toolcall.end', { sessionId, toolCall: event.toolCall });
        break;
      case 'usage':
        context.bus.publish('stream.usage', { sessionId, usage: event.usage });
        break;
      case 'error':
        context.bus.publish('stream.error', { sessionId, error: event.error });
        break;
      case 'done':
        break;
    }
  }
}

/** Batched text deltas for UI consumers — bounds emissions during fast streams. */
export async function* batchedTextDeltas(
  bus: EventBus,
  windowMs = 75,
): AsyncIterableIterator<string[]> {
  for await (const batch of bus.batch('stream.text.delta', windowMs)) {
    yield batch.map((payload) => payload.text);
  }
}
