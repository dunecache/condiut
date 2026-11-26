/**
 * Recursively replace any stored secret with a fixed marker before a value crosses a boundary.
 * Used for event payloads, logs, and API responses (AGENTS.md §12).
 */
export const REDACTED = '[REDACTED]';

export function redactSecrets<T>(value: T, secrets: Iterable<string>): T {
  const needles = [...secrets].filter((secret) => secret.length > 0);
  if (needles.length === 0) return value;

  const walk = (input: unknown): unknown => {
    if (typeof input === 'string') {
      let result = input;
      for (const needle of needles) result = result.split(needle).join(REDACTED);
      return result;
    }
    if (Array.isArray(input)) return input.map(walk);
    if (input !== null && typeof input === 'object') {
      return Object.fromEntries(Object.entries(input).map(([key, child]) => [key, walk(child)]));
    }
    return input;
  };
  return walk(value) as T;
}
