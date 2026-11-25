import { z } from 'zod';
/** Wire form of an error in event payloads and API results. */
export declare const serializedErrorSchema: z.ZodObject<
  {
    name: z.ZodString;
    code: z.ZodEnum<{
      tool: 'tool';
      cancelled: 'cancelled';
      internal: 'internal';
      domain: 'domain';
      provider_auth: 'provider_auth';
      provider_rate_limit: 'provider_rate_limit';
      provider_network: 'provider_network';
      provider_aborted: 'provider_aborted';
      permission: 'permission';
      not_found: 'not_found';
      validation: 'validation';
    }>;
    message: z.ZodString;
    cancelled: z.ZodBoolean;
    details: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
  },
  z.core.$strip
>;
export type SerializedError = z.infer<typeof serializedErrorSchema>;
//# sourceMappingURL=schemas.d.ts.map
