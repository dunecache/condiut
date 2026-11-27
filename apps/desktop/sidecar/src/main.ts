import { redactSecrets } from './handlers.js';
import { startSidecar } from './server.js';

/** Resolve the data directory from the environment, with an argv fallback. */
export function resolveDataDir(
  argv: readonly string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  const fromEnv = env.CONDUIT_DATA_DIR;
  if (fromEnv && fromEnv.length > 0) return fromEnv;
  const index = argv.indexOf('--data-dir');
  if (index >= 0) {
    const value = argv[index + 1];
    if (value && value.length > 0 && !value.startsWith('--')) return value;
  }
  return undefined;
}

/** Boot the sidecar and emit only lifecycle lines; no request data is logged. */
export async function main(): Promise<void> {
  const dataDir = resolveDataDir();
  if (!dataDir) {
    console.error('CONDUIT_DATA_DIR is required (set it or pass --data-dir <path>)');
    process.exitCode = 1;
    return;
  }

  const sidecar = await startSidecar({ dataDir });
  console.log(`CONDUIT_READY ${sidecar.port}`);

  let closing = false;
  const shutdown = (signal: string): void => {
    if (closing) return;
    closing = true;
    void (async () => {
      try {
        await sidecar.close();
      } finally {
        console.log(`CONDUIT_STOPPED ${signal}`);
        process.exit(0);
      }
    })();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

// This module is only ever used as the sidecar entrypoint (it is not exported from index.ts).
void main().catch((error: unknown) => {
  const detail = error instanceof Error ? redactSecrets(error.message) : 'unknown error';
  console.error(`sidecar failed to start: ${detail}`);
  process.exitCode = 1;
});
