import { z } from 'zod';
/** Stable error codes; codes live in shared and never in individual packages (AGENTS.md §7). */
export declare const ERROR_CODES: {
  readonly INTERNAL: 'internal';
  readonly DOMAIN: 'domain';
  readonly PROVIDER_AUTH: 'provider_auth';
  readonly PROVIDER_RATE_LIMIT: 'provider_rate_limit';
  readonly PROVIDER_NETWORK: 'provider_network';
  readonly PROVIDER_ABORTED: 'provider_aborted';
  readonly TOOL: 'tool';
  readonly PERMISSION: 'permission';
  readonly CANCELLED: 'cancelled';
  readonly NOT_FOUND: 'not_found';
  readonly VALIDATION: 'validation';
};
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
export declare const errorCodeSchema: z.ZodEnum<{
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
//# sourceMappingURL=codes.d.ts.map
