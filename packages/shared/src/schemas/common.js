import { z } from 'zod';
/** ISO-8601 timestamp used on every persisted entity. */
export const timestampSchema = z.iso.datetime();
/** AGENTS.md §8: every table has created_at and updated_at. */
export const timestampsSchema = z.object({
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export const metadataSchema = z.record(z.string(), z.unknown());
//# sourceMappingURL=common.js.map
