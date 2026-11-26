import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConduitCore } from '@conduit/api';

export interface TestConnectionResult {
  ok: boolean;
  message: string;
}

/** Report actionable errors for a named provider connection. */
export async function testConnection(
  connectionId?: string,
  dataDir = mkdtempSync(join(tmpdir(), 'conduit-test-connection-')),
): Promise<TestConnectionResult> {
  const core = createConduitCore({ dataDir });
  try {
    const id = connectionId ?? (await core.services.providers.list())[0]?.id;
    if (id === undefined) {
      return {
        ok: false,
        message: 'no provider connection configured — add one with a base URL and credential',
      };
    }
    return await core.services.providers.testConnection(id);
  } finally {
    await core.close();
  }
}
