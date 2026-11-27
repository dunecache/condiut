import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const deepImport = {
  group: ['@conduit/*/*'],
  message: 'Cross-package imports must use the package entrypoint (AGENTS.md §5).',
};

const internals = [
  'shared',
  'persistence',
  'providers',
  'tools',
  'skills',
  'workspace',
  'runtime',
  'core',
  'api',
];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/*.d.ts',
      'packages/persistence/drizzle/**',
      'apps/desktop/src-tauri/target/**',
      'apps/desktop/src-tauri/binaries/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: config.files ?? ['**/*.ts', '**/*.tsx'],
  })),
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parser: tseslint.parser,
      globals: { ...globals.node },
      parserOptions: {
        ecmaFeatures: { jsx: true },
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-undef': 'off',
      'no-duplicate-imports': 'error',
      'no-throw-literal': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-explicit-any': [
        'error',
        { fixToUnknown: true, ignoreRestArgs: false },
      ],
      'no-restricted-imports': ['error', { patterns: [deepImport] }],
    },
  },
  {
    files: ['apps/**/*.ts', 'apps/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: internals
            .filter((name) => name !== 'api')
            .map((name) => ({
              name: `@conduit/${name}`,
              message: 'apps/* may import only @conduit/api (AGENTS.md §5).',
            })),
          patterns: [deepImport],
        },
      ],
    },
  },
  {
    files: ['**/*.mjs', '**/*.js'],
    languageOptions: { globals: { ...globals.node } },
  },
);
