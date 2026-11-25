import { ERROR_CODES } from './codes.js';
import { ConduitError } from './conduit-error.js';

export class DomainError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]) {
    super(ERROR_CODES.DOMAIN, message, options);
  }
}

export class NotFoundError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]) {
    super(ERROR_CODES.NOT_FOUND, message, options);
  }
}

export class ValidationError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]) {
    super(ERROR_CODES.VALIDATION, message, options);
  }
}

export class ProviderError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]) {
    super(ERROR_CODES.PROVIDER_AUTH, message, options);
  }
}

export class ProviderAuthError extends ProviderError {}
export class ProviderRateLimitError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]) {
    super(ERROR_CODES.PROVIDER_RATE_LIMIT, message, options);
  }
}
export class ProviderNetworkError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]) {
    super(ERROR_CODES.PROVIDER_NETWORK, message, options);
  }
}
export class ProviderAbortedError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]) {
    super(ERROR_CODES.PROVIDER_ABORTED, message, options);
  }
}

export class ToolError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]) {
    super(ERROR_CODES.TOOL, message, options);
  }
}

export class PermissionError extends ConduitError {
  constructor(message: string, options?: ConstructorParameters<typeof ConduitError>[2]) {
    super(ERROR_CODES.PERMISSION, message, options);
  }
}

/** Cancellation is always distinguishable from a failure in serialized form. */
export class CancellationError extends ConduitError {
  constructor(
    message = 'operation cancelled',
    options?: ConstructorParameters<typeof ConduitError>[2],
  ) {
    super(ERROR_CODES.CANCELLED, message, options);
  }
}
