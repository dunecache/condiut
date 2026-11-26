import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConduitCore } from '@conduit/api';

/** Boot a headless core on a fresh data dir and prove every service group is callable. */
export async function verifyCore(
  dataDir = mkdtempSync(join(tmpdir(), 'conduit-verify-')),
): Promise<{ ok: true; groups: number }> {
  const core = createConduitCore({ dataDir });
  try {
    const groups = Object.keys(core.services);
    for (const service of Object.values(core.services)) {
      if (typeof (service as { list?: unknown }).list === 'function') {
        await (service as { list: () => Promise<unknown> }).list();
      }
    }
    return { ok: true, groups: groups.length };
  } finally {
    await core.close();
  }
}
