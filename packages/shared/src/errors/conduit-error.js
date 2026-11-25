/** Base class for every error thrown by Conduit. Never throw strings or plain objects. */
export class ConduitError extends Error {
  code;
  details;
  constructor(code, message, options = {}) {
    super(message, { cause: options.cause });
    this.name = new.target.name;
    this.code = code;
    this.details = options.details ?? {};
  }
  /** Structured serialization; no stack traces or credentials are included. */
  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      cancelled: this.code === 'cancelled',
      details: this.details,
    };
  }
}
//# sourceMappingURL=conduit-error.js.map
