import { z } from 'zod';
/** Stable error codes; codes live in shared and never in individual packages (AGENTS.md §7). */
export const ERROR_CODES = {
  INTERNAL: 'internal',
  DOMAIN: 'domain',
  PROVIDER_AUTH: 'provider_auth',
  PROVIDER_RATE_LIMIT: 'provider_rate_limit',
  PROVIDER_NETWORK: 'provider_network',
  PROVIDER_ABORTED: 'provider_aborted',
  TOOL: 'tool',
  PERMISSION: 'permission',
  CANCELLED: 'cancelled',
  NOT_FOUND: 'not_found',
  VALIDATION: 'validation',
};
export const errorCodeSchema = z.enum(Object.values(ERROR_CODES));
//# sourceMappingURL=codes.js.map
