import { statSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { redactSecrets } from '@conduit/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { CredentialVault } from './store.js';

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

describe('credential vault', () => {
  it('round-trips a secret, survives restart, and is never redacted away from payloads', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'conduit-vault-'));
    created.push(dir);
    const vault = new CredentialVault(dir);
    const ref = await vault.put('sk-super-secret-123');
    expect(ref).toMatch(/^cred_/);
    expect(new CredentialVault(dir)).toBeDefined();
    const restarted = new CredentialVault(dir);
    expect(await restarted.get(ref)).toBe('sk-super-secret-123');
    expect(statSync(join(dir, 'vault.key')).mode & 0o777).toBe(0o600);

    const payload = { header: 'Bearer sk-super-secret-123', nested: ['sk-super-secret-123'] };
    const serialized = JSON.stringify(
      redactSecrets(payload, [(await restarted.get(ref)) as string]),
    );
    expect(serialized).not.toContain('sk-super-secret-123');
    expect(serialized).toContain('[REDACTED]');
  });
});
