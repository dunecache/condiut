/** Public entrypoint for the desktop Node sidecar bridge. */
export { ALLOWLIST, isAllowed } from './allowlist.js';
export { createHandler, redactSecrets, serializeApiError, toApiError } from './handlers.js';
export { startSidecar, type SidecarHandle, type SidecarOptions } from './server.js';
export {
  ApiError,
  type ApiErrorCode,
  type ApiErrorPayload,
  type CallRequest,
  type CallResponse,
  type ConduitApiLike,
  type ConduitEventEnvelope,
  type HandleCall,
} from './types.js';
