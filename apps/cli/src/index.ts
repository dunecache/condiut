import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { verifyCore } from './commands/verify-core.js';

/** Public entrypoint for @conduit/cli. */
export const PACKAGE_NAME = '@conduit/cli' as const;
export { verifyCore } from './commands/verify-core.js';

export async function main(argv: string[] = process.argv): Promise<void> {
  const program = new Command();
  program.name('conduit').description('Local-first multi-agent orchestration platform');
  program
    .command('verify-core')
    .description('boot a headless core and verify every service group')
    .option('--data-dir <dir>', 'data directory', undefined)
    .action(async (options: { dataDir?: string }) => {
      const result = await verifyCore(options.dataDir);
      console.log(`verify-core: ok (${result.groups} service groups)`);
    });
  await program.parseAsync(argv);
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
if (entry === fileURLToPath(import.meta.url)) void main();
