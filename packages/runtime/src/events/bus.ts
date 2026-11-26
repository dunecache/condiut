import { ConduitError, ERROR_CODES } from '@conduit/shared';
import { Subscriber } from './subscriber.js';
import type { BusEvent, ConduitEventMap, SubscribeOptions } from './types.js';

type EventType = keyof ConduitEventMap;
type AnyEvent = { [K in EventType]: BusEvent<ConduitEventMap, K> }[EventType];
type RawOptions = SubscribeOptions & { onItem?: (event: AnyEvent) => void };

/** In-process typed event bus. No broker, no cross-boundary callbacks (ADR-004). */
export class EventBus {
  private readonly subscribers = new Map<EventType, Set<Subscriber<AnyEvent>>>();
  private readonly allSubscribers = new Set<Subscriber<AnyEvent>>();
  private readonly owned = new Set<Subscriber<unknown>>();
  private disposed = false;

  /** Publish to every subscriber of one event type, in call order. */
  publish<K extends EventType>(type: K, payload: ConduitEventMap[K]): void {
    if (this.disposed) throw new ConduitError(ERROR_CODES.DOMAIN, 'event bus is disposed');
    const event = { type, payload, timestamp: new Date().toISOString() } as AnyEvent;
    for (const subscriber of this.subscribers.get(type) ?? []) subscriber.push(event);
    for (const subscriber of this.allSubscribers) subscriber.push(event);
  }

  /** Subscribe to every event type synchronously (used by the API event stream). */
  all(options: SubscribeOptions = {}): Subscriber<AnyEvent> {
    const subscriber = new Subscriber<AnyEvent>(options.capacity ?? 1024);
    this.allSubscribers.add(subscriber);
    subscriber.onClose = () => this.allSubscribers.delete(subscriber);
    options.signal?.addEventListener('abort', () => subscriber.close(), { once: true });
    return subscriber;
  }

  /** Async iterator over every event type — feeds the API event stream. */
  async *streamAll(options: SubscribeOptions = {}): AsyncIterableIterator<AnyEvent> {
    const subscriber = this.all(options);
    try {
      for await (const event of subscriber) yield event;
    } finally {
      subscriber.close();
    }
  }

  /** Subscribe with a bounded, drop-oldest buffer. */
  subscribe<K extends EventType>(
    type: K,
    options: SubscribeOptions = {},
  ): Subscriber<BusEvent<ConduitEventMap, K>> {
    return this.subscribeRaw(type, options);
  }

  /** Async iterator over one event type; closes the subscription on early exit. */
  async *stream<K extends EventType>(
    type: K,
    options: SubscribeOptions = {},
  ): AsyncIterableIterator<BusEvent<ConduitEventMap, K>> {
    const subscriber = this.subscribe(type, options);
    try {
      for await (const event of subscriber) yield event;
    } finally {
      subscriber.close();
    }
  }

  /** Coalesce many payloads into one emission per time window — used for streaming deltas. */
  async *batch<K extends EventType>(
    type: K,
    windowMs = 75,
    capacity = 1024,
  ): AsyncIterableIterator<ConduitEventMap[K][]> {
    const output = new Subscriber<ConduitEventMap[K][]>(capacity);
    this.owned.add(output as Subscriber<unknown>);
    let pending: ConduitEventMap[K][] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;

    const flush = (): void => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      if (pending.length > 0) {
        output.push(pending);
        pending = [];
      }
    };

    const input = this.subscribeRaw(type, {
      capacity: capacity * 10,
      onItem: (event) => {
        pending.push(event.payload as ConduitEventMap[K]);
        if (timer === undefined) timer = setTimeout(flush, windowMs);
      },
    });

    try {
      for await (const batched of output) yield batched;
    } finally {
      input.close();
      flush();
      output.close();
      this.owned.delete(output as Subscriber<unknown>);
    }
  }

  /** Flush and close every subscriber. Further publishes are rejected. */
  async dispose(): Promise<void> {
    this.disposed = true;
    for (const set of this.subscribers.values()) {
      for (const subscriber of set) subscriber.close();
    }
    for (const subscriber of this.owned) subscriber.close();
    for (const subscriber of this.allSubscribers) subscriber.close();
    this.subscribers.clear();
    this.allSubscribers.clear();
    await Promise.resolve();
  }

  private subscribeRaw<K extends EventType>(
    type: K,
    options: RawOptions = {},
  ): Subscriber<BusEvent<ConduitEventMap, K>> {
    if (this.disposed) throw new ConduitError(ERROR_CODES.DOMAIN, 'event bus is disposed');
    const subscriber = new Subscriber<AnyEvent>(options.capacity ?? 1024, options.onItem);
    let set = this.subscribers.get(type);
    if (set === undefined) {
      set = new Set();
      this.subscribers.set(type, set);
    }
    set.add(subscriber);
    subscriber.onClose = () => {
      set?.delete(subscriber);
      if (set?.size === 0) this.subscribers.delete(type);
    };
    options.signal?.addEventListener('abort', () => subscriber.close(), { once: true });
    return subscriber as unknown as Subscriber<BusEvent<ConduitEventMap, K>>;
  }
}
