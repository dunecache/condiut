import { pino, type Logger } from 'pino';
import type { SerializedError } from '@conduit/shared';

export type { Logger } from 'pino';
import { EventBus } from '../events/bus.js';

export interface TranscriptEntry {
  type: string;
  payload: unknown;
  timestamp: string;
}

/** Structured, ordered execution transcript asserted by the integration gate. */
export class ExecutionTranscript {
  private readonly entries: TranscriptEntry[] = [];
  private readonly stop: () => void;

  constructor(bus: EventBus, runId: string) {
    const subscriber = bus.all();
    this.stop = () => subscriber.close();
    void (async () => {
      for await (const event of subscriber) {
        const payload = event.payload as { runId?: string };
        if (payload?.runId !== undefined && payload.runId !== runId) continue;
        this.entries.push({ type: event.type, payload: event.payload, timestamp: event.timestamp });
      }
    })();
  }

  snapshot(): TranscriptEntry[] {
    return [...this.entries];
  }

  close(): void {
    this.stop();
  }
}

/** Component-scoped structured logger; never logs credentials or full prompts (AGENTS.md §12). */
export function createExecutionLogger(component = 'runtime'): Logger {
  return pino({ name: `conduit.${component}`, level: process.env['LOG_LEVEL'] ?? 'warn' });
}

export interface FailureRecord {
  runId: string;
  reason: string;
  error: SerializedError;
}

export function recordFailure(logger: Logger, failure: FailureRecord): void {
  logger.error(
    { runId: failure.runId, code: failure.error.code, reason: failure.reason },
    'execution failed',
  );
}
