import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ValidationError } from '@conduit/shared';

interface CipherRecord {
  iv: string;
  tag: string;
  data: string;
}

/** Encrypted local credential vault. Secrets never enter the DB, events, logs, or API payloads. */
export class CredentialVault {
  private readonly keyPath: string;
  private readonly storePath: string;
  private key: Uint8Array | undefined;

  constructor(private readonly dataDir: string) {
    this.keyPath = join(dataDir, 'vault.key');
    this.storePath = join(dataDir, 'vault.json');
  }

  /** Create the 0600 master key and empty store if absent; idempotent across restarts. */
  async init(): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    try {
      this.key = new Uint8Array(await readFile(this.keyPath));
    } catch {
      this.key = randomBytes(32);
      await writeFile(this.keyPath, this.key, { mode: 0o600 });
      await chmod(this.keyPath, 0o600);
      await writeFile(this.storePath, '{}', { mode: 0o600 });
      await chmod(this.storePath, 0o600);
    }
    if (this.key.length !== 32) throw new ValidationError('invalid vault key length');
  }

  /** Store a secret and return its opaque reference. */
  async put(secret: string): Promise<string> {
    await this.init();
    const records = await this.readStore();
    const ref = `cred_${randomUUID()}`; // opaque credential reference, not a domain entity ID
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key as Uint8Array, iv);
    const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    records[ref] = {
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      data: encrypted.toString('base64'),
    };
    await this.writeStore(records);
    return ref;
  }

  async get(ref: string): Promise<string | undefined> {
    await this.init();
    const record = (await this.readStore())[ref];
    if (record === undefined) return undefined;
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key as Uint8Array,
      Buffer.from(record.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(record.data, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }

  async delete(ref: string): Promise<boolean> {
    await this.init();
    const records = await this.readStore();
    if (records[ref] === undefined) return false;
    delete records[ref];
    await this.writeStore(records);
    return true;
  }

  async refs(): Promise<string[]> {
    await this.init();
    return Object.keys(await this.readStore());
  }

  private async readStore(): Promise<Record<string, CipherRecord>> {
    try {
      return JSON.parse(await readFile(this.storePath, 'utf8')) as Record<string, CipherRecord>;
    } catch {
      return {};
    }
  }

  private async writeStore(records: Record<string, CipherRecord>): Promise<void> {
    await writeFile(this.storePath, JSON.stringify(records), { mode: 0o600 });
    await chmod(this.storePath, 0o600);
  }
}

export function createCredentialVault(dataDir: string): CredentialVault {
  return new CredentialVault(dataDir);
}
