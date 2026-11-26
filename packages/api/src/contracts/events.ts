import { z } from 'zod';

/** Wire envelope for the typed event stream consumed by every client (ARCHITECTURE §5). */
export const conduitEventEnvelopeSchema = z.object({
  /** Stable event identity for idempotent projection; assigned by the core stream. */
  id: z.string().optional(),
  /** Monotonic sequence for per-run ordering; assigned by the core stream. */
  sequence: z.number().int().nonnegative().optional(),
  type: z.string().min(1),
  payload: z.unknown(),
  timestamp: z.iso.datetime(),
});

export type ConduitEventEnvelope = z.infer<typeof conduitEventEnvelopeSchema>;

export type ConduitEventStream = AsyncIterable<ConduitEventEnvelope>;
