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
          include: ['**/src/**/*.test.ts', 'scripts/**/*.test.mjs'],
          exclude: ['**/node_modules/**', '**/dist/**', 'scripts/**/__integration__/**'],
        },
      },
      {
        resolve: { alias: aliases },
        test: {
          name: 'integration',
          environment: 'node',
          testTimeout: 20_000,
          include: [
            '**/__integration__/**/*.int.test.ts',
            'scripts/**/__integration__/**/*.int.test.mjs',
          ],
          exclude: ['**/node_modules/**', '**/dist/**'],
          passWithNoTests: true,
        },
      },
    ],
  },
});
