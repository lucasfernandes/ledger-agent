// Runs node-pg-migrate against DATABASE_URL. Usage: node scripts/migrate.mjs up|down
// `up` applies all pending migrations; `down` reverts the last one.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';

const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

// Default from docs/plan.en-US.md section 6, so `npm run migrate` works without a .env.
const DEFAULT_DATABASE_URL = 'postgres://ledger:ledger@localhost:5432/ledger';

const direction = process.argv[2];
if (direction !== 'up' && direction !== 'down') {
  console.error('Usage: node scripts/migrate.mjs up|down');
  process.exit(1);
}

await runner({
  databaseUrl: process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL,
  dir: fileURLToPath(new URL('../migrations', import.meta.url)),
  ignorePattern: '\\..*',
  migrationsTable: 'pgmigrations',
  direction,
  count: direction === 'up' ? Infinity : 1,
  checkOrder: true,
  log: (message) => console.log(message),
});
