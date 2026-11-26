import { defineConfig } from 'vitest/config';
import { aliases } from './vitest.shared.js';

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias: aliases },
        test: {
          name: 'unit',
          environment: 'node',
          testTimeout: 20_000,
          include: ['**/src/**/*.test.ts', '**/src/**/*.test.tsx', 'scripts/**/*.test.mjs'],
          exclude: ['**/node_modules/**', '**/dist/**', 'scripts/**/__integration__/**'],
        },
      },
      {
        resolve: { alias: aliases },
        test: {
          name: 'integration',
          environment: 'node',
          testTimeout: 30_000,
          include: [
            '**/__integration__/**/*.int.test.ts',
            '**/__integration__/**/*.int.test.tsx',
            'scripts/**/__integration__/**/*.int.test.mjs',
          ],
          exclude: ['**/node_modules/**', '**/dist/**'],
          passWithNoTests: true,
        },
      },
    ],
  },
});
