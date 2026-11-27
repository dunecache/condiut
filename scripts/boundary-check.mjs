#!/usr/bin/env node
/**
 * Enforces the package dependency rules in AGENTS.md §5.
 * Pure functions are exported so the rules can be tested directly.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** @type {Readonly<Record<string, readonly string[]>>} */
export const ALLOWED_DEPENDENCIES = Object.freeze({
  '@conduit/shared': [],
  '@conduit/persistence': ['@conduit/shared'],
  '@conduit/providers': ['@conduit/shared', '@conduit/runtime'],
  '@conduit/tools': ['@conduit/shared', '@conduit/workspace'],
  '@conduit/skills': ['@conduit/shared'],
  '@conduit/workspace': ['@conduit/shared'],
  '@conduit/runtime': ['@conduit/shared', '@conduit/persistence'],
  '@conduit/core': [
    '@conduit/shared',
    '@conduit/persistence',
    '@conduit/runtime',
    '@conduit/providers',
    '@conduit/tools',
    '@conduit/skills',
    '@conduit/workspace',
  ],
  '@conduit/api': ['@conduit/core', '@conduit/shared'],
  '@conduit/tui': ['@conduit/api'],
  '@conduit/cli': ['@conduit/api', '@conduit/tui'],
  '@conduit/desktop': ['@conduit/api'],
});

const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];

/**
 * Read every workspace package.json under apps/ and packages/.
 * @param {string} root repository root
 * @returns {Array<{name: string, [key: string]: unknown}>}
 */
export function readWorkspaceManifests(root = ROOT) {
  /** @type {Array<{name: string, [key: string]: unknown}>} */
  const manifests = [];
  for (const folder of ['packages', 'apps']) {
    const directory = join(root, folder);
    if (!existsSync(directory)) continue;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const manifestPath = join(directory, entry.name, 'package.json');
      if (!existsSync(manifestPath)) continue;
      manifests.push(JSON.parse(readFileSync(manifestPath, 'utf8')));
    }
  }
  return manifests;
}

/**
 * Return a human-readable violation for every illegal internal dependency.
 * @param {Array<{name: string, [key: string]: unknown}>} manifests
 * @returns {string[]}
 */
export function findBoundaryViolations(manifests) {
  /** @type {string[]} */
  const violations = [];
  const known = new Set(Object.keys(ALLOWED_DEPENDENCIES));

  for (const manifest of manifests) {
    const name = manifest.name;
    if (!known.has(name)) {
      violations.push(`${String(name)}: not a declared workspace package`);
      continue;
    }
    const allowed = ALLOWED_DEPENDENCIES[name] ?? [];
    for (const field of DEPENDENCY_FIELDS) {
      const deps = manifest[field];
      if (typeof deps !== 'object' || deps === null) continue;
      for (const dep of Object.keys(deps)) {
        if (!dep.startsWith('@conduit/')) continue;
        if (!known.has(dep)) {
          violations.push(`${name}: ${field} declares unknown internal package ${dep}`);
        } else if (!allowed.includes(dep)) {
          violations.push(
            `${name}: ${field} -> ${dep} violates AGENTS.md §5 ` +
              `(allowed: ${allowed.length > 0 ? allowed.join(', ') : 'none'})`,
          );
        }
      }
    }
  }
  return violations;
}

/**
 * ADR-002: Vercel AI SDK imports are legal only inside packages/providers.
 * @param {string} root repository root
 * @returns {string[]}
 */
export function findAiSdkLeaks(root = ROOT) {
  /** @type {string[]} */
  const leaks = [];
  const pattern = /from\s+['"](ai|@ai-sdk\/[^'"]+)['"]/;
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const absolute = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== 'dist') walk(absolute);
      } else if (entry.name.endsWith('.ts') && pattern.test(readFileSync(absolute, 'utf8'))) {
        leaks.push(absolute.slice(root.length + 1));
      }
    }
  };
  for (const folder of ['packages', 'apps']) {
    const base = join(root, folder);
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (!entry.isDirectory() || (folder === 'packages' && entry.name === 'providers')) continue;
      const src = join(base, entry.name, 'src');
      if (existsSync(src) && statSync(src).isDirectory()) walk(src);
    }
  }
  return leaks;
}

function main() {
  const manifests = readWorkspaceManifests();
  const violations = findBoundaryViolations(manifests);
  if (violations.length > 0) {
    console.error('Boundary check failed (AGENTS.md §5):');
    for (const violation of violations) console.error(`  - ${violation}`);
    process.exitCode = 1;
    return;
  }
  const leaks = findAiSdkLeaks();
  if (leaks.length > 0) {
    console.error('ADR-002 violation: AI SDK imports outside packages/providers:');
    for (const leak of leaks) console.error(`  - ${leak}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Boundary check passed (${manifests.length} workspace packages, AI SDK contained).`);
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
if (entry === fileURLToPath(import.meta.url)) main();
