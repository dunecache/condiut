import { describe, expect, it } from 'vitest';
import { ALLOWLIST, isAllowed } from './allowlist.js';

const EXPECTED = [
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
];

describe('sidecar allowlist', () => {
  it('contains exactly the approved service methods', () => {
    expect([...ALLOWLIST].sort()).toEqual([...EXPECTED].sort());
    expect(ALLOWLIST.size).toBe(15);
  });

  it('recognises only exact, case-sensitive service/method pairs', () => {
    for (const pair of EXPECTED) {
      const [service, method] = pair.split('.') as [string, string];
      expect(isAllowed(service, method)).toBe(true);
    }
    expect(isAllowed('tools', 'execute')).toBe(false);
    expect(isAllowed('secrets', 'delete')).toBe(false);
    expect(isAllowed('sessions', 'List')).toBe(false);
    expect(isAllowed('Sessions', 'list')).toBe(false);
    expect(isAllowed('sessions.list', 'ignored')).toBe(false);
    expect(isAllowed('', '')).toBe(false);
  });
});
