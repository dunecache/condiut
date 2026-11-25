import { z } from 'zod';

/** Wire envelope for the typed event stream consumed by every client (ARCHITECTURE §5). */
export const conduitEventEnvelopeSchema = z.object({
  type: z.string().min(1),
  payload: z.unknown(),
  timestamp: z.iso.datetime(),
});

export type ConduitEventEnvelope = z.infer<typeof conduitEventEnvelopeSchema>;

export type ConduitEventStream = AsyncIterable<ConduitEventEnvelope>;
