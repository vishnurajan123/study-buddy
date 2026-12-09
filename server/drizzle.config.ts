import { defineConfig } from 'drizzle-kit';

// Bun loads server/.env automatically; drizzle-kit reads DATABASE_URL from it.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
