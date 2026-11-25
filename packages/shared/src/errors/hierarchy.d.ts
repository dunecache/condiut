import { ConduitError } from './conduit-error.js';
export declare class DomainError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]);
}
export declare class NotFoundError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]);
}
export declare class ValidationError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]);
}
export declare class ProviderError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]);
}
export declare class ProviderAuthError extends ProviderError {}
export declare class ProviderRateLimitError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]);
}
export declare class ProviderNetworkError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]);
}
export declare class ProviderAbortedError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]);
}
export declare class ToolError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]);
}
export declare class PermissionError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]);
}
/** Cancellation is always distinguishable from a failure in serialized form. */
export declare class CancellationError extends ConduitError {
  constructor(message?: string, options?: ConstructorParameters<typeof ConduitError>[2]);
}
//# sourceMappingURL=hierarchy.d.ts.map
