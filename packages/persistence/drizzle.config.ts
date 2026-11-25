import { defineConfig } from 'drizzle-kit';

/** Drizzle CLI is wired here; the schema is intentionally empty until M1-LB-T2. */
export default defineConfig({
  schema: './src/schema/index.ts',
  out: './drizzle',
  dialect: 'sqlite',
  dbCredentials: { url: './conduit.db' },
  verbose: true,
  strict: true,
});
