import { randomUUID } from 'node:crypto';
import { isAllowed } from './allowlist.js';
import {
  ApiError,
  type ApiErrorCode,
  type ApiErrorPayload,
  type ConduitApiLike,
  type HandleCall,
} from './types.js';

/** Keys whose string values must never survive an error round-trip. */
const SENSITIVE_KEY =
  /(?:api[_-]?key|apikey|secret|token|password|passwd|credential|authorization|private[_-]?key)/i;

/** Common credential shapes; applied to messages and to forwarded event payloads. */
const SECRET_PATTERNS: readonly RegExp[] = [
  /\b(?:sk|pk|rk)(?:-[A-Za-z0-9]+){2,}\b/gi,
  /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g,
  /\bBearer\s+[^\s"'{},;]+/gi,
  /\b(?:api[_-]?key|apikey|secret|token|password|passwd|credential|authorization)\b\s*[:=]\s*["']?[^\s"'`,;}&}\]]+/gi,
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function matchesSecret(value: string): boolean {
  return SECRET_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(value);
  });
}

/** Collect literal secret values from the call args so they can be scrubbed verbatim. */
function collectSensitiveValues(
  value: unknown,
  out: string[],
  depth = 0,
  seen = new Set<object>(),
): string[] {
  if (depth > 4 || value === undefined || value === null) return out;
  if (typeof value === 'string') {
    if (matchesSecret(value)) out.push(value);
    return out;
  }
  if (typeof value !== 'object' || seen.has(value)) return out;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) collectSensitiveValues(item, out, depth + 1, seen);
    return out;
  }
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') {
      if (SENSITIVE_KEY.test(key) || matchesSecret(item)) out.push(item);
    } else {
      collectSensitiveValues(item, out, depth + 1, seen);
    }
  }
  return out;
}

/** Scrub credential-shaped text before it can reach the client or a log line. */
export function redactSecrets(text: string, args?: unknown): string {
  let result = text;
  for (const value of collectSensitiveValues(args, [])) {
    if (value.length >= 4) result = result.split(value).join('[redacted]');
  }
  for (const pattern of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    result = result.replace(pattern, '[redacted]');
  }
  return result;
}

/** Map an arbitrary thrown value onto the bridge's stable error taxonomy. */
export function toApiError(error: unknown, args?: unknown): ApiError {
  if (error instanceof ApiError) return error;
  const code = isRecord(error) && typeof error.code === 'string' ? error.code.toLowerCase() : '';
  const name = error instanceof Error ? error.name.toLowerCase() : '';
  let mapped: ApiErrorCode = 'internal';
  if (
    code === 'cancelled' ||
    code === 'abort_err' ||
    name.includes('abort') ||
    name.includes('cancel')
  ) {
    mapped = 'cancelled';
  } else if (
    code === 'forbidden' ||
    code === 'permission' ||
    code === 'eacces' ||
    name.includes('forbidden') ||
    name.includes('permission')
  ) {
    mapped = 'forbidden';
  } else if (code === 'not_found' || code === 'enoent' || name.includes('notfound')) {
    mapped = 'not_found';
  } else if (
    code === 'validation' ||
    code === 'domain' ||
    name.includes('validation') ||
    name.includes('zod')
  ) {
    mapped = 'validation';
  } else if (code.startsWith('provider') || name.includes('provider')) {
    mapped = 'provider';
  }
  const raw =
    error instanceof Error && error.message
      ? error.message
      : isRecord(error) && typeof error.message === 'string'
        ? error.message
        : typeof error === 'string' && error.length > 0
          ? error
          : 'sidecar call failed';
  const message = redactSecrets(raw, args).slice(0, 512);
  return new ApiError(mapped, message.length > 0 ? message : 'sidecar call failed');
}

/** Serialize a bridge error without leaking its cause, details, or stack. */
export function serializeApiError(error: ApiError): ApiErrorPayload {
  return {
    name: 'ApiError',
    code: error.code,
    message: error.message,
    cancelled: error.code === 'cancelled',
  };
}

/**
 * Core service methods that take positional parameters. The wire protocol uses a single named-args
 * object for every call; the bridge translates it here so contracts stay untouched. Methods not in
 * this map receive the object as their one argument (create/send/list operations).
 */
const ARG_ALIASES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'secrets.put': { secret: 'credential' },
};

const POSITIONAL_ARGS: Readonly<Record<string, readonly string[]>> = {
  'sessions.get': ['id'],
  'sessions.rename': ['id', 'label'],
  'sessions.remove': ['id'],
  'sessions.history': ['id'],
  'providers.get': ['id'],
  'providers.testConnection': ['id'],
  'secrets.put': ['secret'],
  'chat.cancel': ['requestId'],
};

/**
 * Build an allowlist-guarded dispatcher over the injected application API.
 * Request arguments are translated to the core's positional signatures and never logged.
 */
export function createHandler(api: ConduitApiLike): HandleCall {
  return async function handleCall(service, method, args, id) {
    const callId = id && id.length > 0 ? id : randomUUID();
    if (!isAllowed(service, method)) {
      return {
        id: callId,
        ok: false,
        error: serializeApiError(new ApiError('forbidden', 'service method not allowed')),
      };
    }
    const group = api.services[service];
    const fn = group?.[method];
    if (typeof fn !== 'function') {
      return {
        id: callId,
        ok: false,
        error: serializeApiError(new ApiError('not_found', 'service method unavailable')),
      };
    }
    try {
      const key = `${service}.${method}`;
      const names = POSITIONAL_ARGS[key];
      const invokeArgs =
        names === undefined
          ? [args]
          : names.map((name) => {
              if (!isRecord(args)) return undefined;
              const alias = ARG_ALIASES[key]?.[name];
              return args[name] ?? (alias === undefined ? undefined : args[alias]);
            });
      const result = await (fn as (...input: unknown[]) => unknown).call(group, ...invokeArgs);
      return { id: callId, ok: true, result };
    } catch (error) {
      return { id: callId, ok: false, error: serializeApiError(toApiError(error, args)) };
    }
  };
}
