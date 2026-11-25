/** Bounded async queue: one subscriber, ordered delivery, drop-oldest on overflow. */
export class Subscriber<T> implements AsyncIterable<T> {
  private readonly buffer: T[] = [];
  private readonly waiters: Array<(result: IteratorResult<T>) => void> = [];
  private closed = false;

  onClose?: () => void;
  readonly capacity: number;

  constructor(
    capacity = 1024,
    private readonly onItem?: (item: T) => void,
  ) {
    if (capacity < 1) throw new RangeError('subscriber capacity must be >= 1');
    this.capacity = capacity;
  }

  /** Number of items currently buffered (used by backpressure tests). */
  get pending(): number {
    return this.buffer.length;
  }

  push(item: T): void {
    if (this.closed) return;
    this.onItem?.(item);
    this.buffer.push(item);
    if (this.buffer.length > this.capacity) this.buffer.shift();
    this.flush();
  }

  next(): Promise<IteratorResult<T>> {
    if (this.buffer.length > 0) {
      return Promise.resolve({ value: this.buffer.shift() as T, done: false });
    }
    if (this.closed) return Promise.resolve({ value: undefined, done: true });
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  /** Mark closed; buffered items are still delivered before the iterator finishes. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.flush();
    this.onClose?.();
  }

  private flush(): void {
    while (this.waiters.length > 0) {
      const resolve = this.waiters.shift() as (result: IteratorResult<T>) => void;
      const value = this.buffer.shift();
      if (value !== undefined) {
        resolve({ value, done: false });
      } else if (this.closed) {
        resolve({ value: undefined, done: true });
      } else {
        this.waiters.unshift(resolve);
        return;
      }
    }
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: () => this.next(),
      return: async () => {
        this.close();
        return { value: undefined, done: true };
      },
    };
  }
}
