// Applies the migrations in drizzle/ that the database has not had yet: bun run db:migrate:deploy
// Used on deploy (the Docker image runs it before the API starts) instead of `drizzle-kit migrate`,
// which is a development tool (devDependency) not shipped in the image. Both record what they
// applied in the same table (drizzle.__drizzle_migrations), so either can be used on one database.
// Each migration runs in a transaction: a failing one is rolled back and the API does not start.
import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: url });
try {
  await migrate(drizzle(pool), { migrationsFolder: resolve(import.meta.dirname, '../../drizzle') });
  console.log('Migrations are up to date.');
} catch (err) {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
