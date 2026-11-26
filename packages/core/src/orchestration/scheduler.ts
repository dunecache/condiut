export interface SchedulerStatus {
  active: number;
  queued: number;
  completed: number;
}

interface QueuedTask {
  key: string;
  run: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

/** Fair FIFO concurrency pool for child sessions. */
export class ChildScheduler {
  private active = 0;
  private completed = 0;
  private readonly queue: QueuedTask[] = [];

  constructor(readonly maxConcurrent = 2) {
    if (maxConcurrent < 1) throw new RangeError('maxConcurrent must be >= 1');
  }

  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        key,
        run: task as () => Promise<unknown>,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.drain();
    });
  }

  status(): SchedulerStatus {
    return { active: this.active, queued: this.queue.length, completed: this.completed };
  }

  private drain(): void {
    while (this.active < this.maxConcurrent && this.queue.length > 0) {
      const next = this.queue.shift() as QueuedTask;
      this.active += 1;
      Promise.resolve()
        .then(next.run)
        .then((value) => {
          this.completed += 1;
          next.resolve(value);
        })
        .catch((error: unknown) => {
          this.completed += 1;
          next.reject(error);
        })
        .finally(() => {
          this.active -= 1;
          this.drain();
        });
    }
  }
}
