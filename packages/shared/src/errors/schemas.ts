import { z } from 'zod';
import { errorCodeSchema } from './codes.js';

/** Wire form of an error in event payloads and API results. */
export const serializedErrorSchema = z.object({
  name: z.string(),
  code: errorCodeSchema,
  message: z.string(),
  /** Cancellation is a distinct outcome, not a failure (see acceptance criterion b). */
  cancelled: z.boolean(),
  details: z.record(z.string(), z.unknown()).default({}),
});

export type SerializedError = z.infer<typeof serializedErrorSchema>;
