// Connectivity check: bun run db:ping (inside server/). Bun loads server/.env automatically.
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Copy server/.env.example to server/.env and fill it in.');
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
try {
  await client.connect();
  const { rows } = await client.query<{ version: string }>('select version()');
  console.log('Connected:', rows[0]?.version);
} catch (err) {
  console.error('Could not connect to Postgres:', (err as Error).message);
  process.exitCode = 1;
} finally {
  await client.end();
}
