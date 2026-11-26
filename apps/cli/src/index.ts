import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { testConnection } from './commands/test-connection.js';
import { verifyCore } from './commands/verify-core.js';

/** Public entrypoint for @conduit/cli. */
export const PACKAGE_NAME = '@conduit/cli' as const;
export { verifyCore } from './commands/verify-core.js';
export { testConnection } from './commands/test-connection.js';

export async function main(argv: string[] = process.argv): Promise<void> {
  const program = new Command();
  program.name('conduit').description('Local-first multi-agent orchestration platform');
  program
    .command('verify-core')
    .description('boot a headless core and verify every service group')
    .option('--data-dir <dir>', 'data directory')
    .action(async (options: { dataDir?: string }) => {
      const result = await verifyCore(options.dataDir);
      console.log(`verify-core: ok (${result.groups} service groups)`);
    });
  program
    .command('test-connection')
    .description('test a provider connection and report actionable errors')
    .option('--connection <id>', 'connection ID')
    .option('--data-dir <dir>', 'data directory')
    .action(async (options: { connection?: string; dataDir?: string }) => {
      const result = await testConnection(options.connection, options.dataDir);
      if (result.ok) console.log(result.message);
      else {
        console.error(result.message);
        process.exitCode = 1;
      }
    });
  await program.parseAsync(argv);
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
if (entry === fileURLToPath(import.meta.url)) void main();
