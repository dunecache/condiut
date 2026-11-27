#!/usr/bin/env node
/**
 * Bundle the Node sidecar into a single executable placed where Tauri's `externalBin`
 * expects it. The file carries a shebang so Tauri can spawn it directly on Linux.
 * Runtime requirement: Node.js >= 24 on PATH (needed for built-in `node:sqlite`).
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'src-tauri', 'binaries', 'conduit-core');
mkdirSync(dirname(output), { recursive: true });

execFileSync('node', [join(root, 'scripts', 'generate-migrations.mjs')], { cwd: root, stdio: 'inherit' });

execFileSync(
  'pnpm',
  [
    'exec',
    'esbuild',
    join(root, 'sidecar', 'src', 'main.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--target=node24',
    `--outfile=${output}`,
    // Pino (and a few other CJS deps) call require() at runtime. Provide it in ESM scope.
    `--banner:js=${[
      '#!/usr/bin/env node',
      "import { createRequire as __cr } from 'node:module';",
      "import { fileURLToPath as __furl } from 'node:url';",
      "import { dirname as __dn } from 'node:path';",
      'const require = __cr(import.meta.url);',
      'const __filename = __furl(import.meta.url);',
      'const __dirname = __dn(__filename);',
    ].join('\n')}`,
    '--log-level=warning',
  ],
  { cwd: root, stdio: 'inherit' },
);
chmodSync(output, 0o755);

const triple = execFileSync('rustc', ['--print', 'host-tuple'], {
  encoding: 'utf8',
}).trim();
if (triple.length === 0) throw new Error('could not determine host target triple');
const suffixed = `${output}-${triple}`;
copyFileSync(output, suffixed);
chmodSync(suffixed, 0o755);
console.log(`prepared sidecar: ${suffixed}`);
