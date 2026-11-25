import { z } from 'zod';
/** ISO-8601 timestamp used on every persisted entity. */
export declare const timestampSchema: z.ZodISODateTime;
export type Timestamp = z.infer<typeof timestampSchema>;
/** AGENTS.md §8: every table has created_at and updated_at. */
export declare const timestampsSchema: z.ZodObject<
  {
    createdAt: z.ZodISODateTime;
    updatedAt: z.ZodISODateTime;
  },
  z.core.$strip
>;
export declare const metadataSchema: z.ZodRecord<z.ZodString, z.ZodUnknown>;
export type Metadata = z.infer<typeof metadataSchema>;
//# sourceMappingURL=common.d.ts.map
