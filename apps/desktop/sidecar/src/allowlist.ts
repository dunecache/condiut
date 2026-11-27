/**
 * The loopback bridge is a least-privilege door into the application API: only the
 * `service.method` pairs the desktop app actually uses may be dispatched over HTTP.
 */
export const ALLOWLIST: ReadonlySet<string> = new Set([
  'sessions.list',
  'sessions.get',
  'sessions.create',
  'sessions.rename',
  'sessions.remove',
  'sessions.history',
  'chat.send',
  'chat.cancel',
  'providers.list',
  'providers.get',
  'providers.create',
  'providers.testConnection',
  'definitions.list',
  'definitions.create',
  'secrets.put',
]);

/** True only for an exact, case-sensitive allowlisted service/method pair. */
export function isAllowed(service: string, method: string): boolean {
  return ALLOWLIST.has(`${service}.${method}`);
}
