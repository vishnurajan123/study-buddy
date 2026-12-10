// Creates the database named in DATABASE_URL if it does not exist yet: bun run db:create
// It connects to the built-in "postgres" database with the same user, because you
// cannot connect to a database that does not exist. Bun loads server/.env automatically.
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Copy server/.env.example to server/.env and fill it in.');
  process.exit(1);
}

const target = new URL(url);
const dbName = decodeURIComponent(target.pathname.slice(1));
if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
  console.error(`Refusing unusual database name "${dbName}" (letters, digits and _ only).`);
  process.exit(1);
}
const admin = new URL(url);
admin.pathname = '/postgres';

const client = new pg.Client({ connectionString: admin.toString() });
try {
  await client.connect();
  const { rowCount } = await client.query('select 1 from pg_database where datname = $1', [dbName]);
  if (rowCount) {
    console.log(`Database "${dbName}" already exists.`);
  } else {
    // Identifiers cannot be query parameters, hence the name check above.
    await client.query(`create database "${dbName}"`);
    console.log(`Created database "${dbName}".`);
  }
} catch (err) {
  console.error('Could not create the database:', (err as Error).message);
  process.exitCode = 1;
} finally {
  await client.end();
}
