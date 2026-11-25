import { fileURLToPath } from 'node:url';

const packages = [
  'shared',
  'persistence',
  'providers',
  'tools',
  'skills',
  'workspace',
  'runtime',
  'core',
  'api',
] as const;
const apps = ['tui', 'cli'] as const;

const sourceAlias = (folder: 'packages' | 'apps', name: string): [string, string] => [
  `@conduit/${name}`,
  fileURLToPath(new URL(`./${folder}/${name}/src/index.ts`, import.meta.url)),
];

/** Resolve @conduit/* imports to source so tests run without a prior build. */
export const aliases = Object.fromEntries([
  ...packages.map((name) => sourceAlias('packages', name)),
  ...apps.map((name) => sourceAlias('apps', name)),
]) as Record<string, string>;
