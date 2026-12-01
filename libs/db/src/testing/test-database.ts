import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { createPool } from '../pool';

const execFileAsync = promisify(execFile);

/** Same image as docker-compose and CI. */
export const TEST_POSTGRES_IMAGE = 'pgvector/pgvector:pg16';

// libs/db/{src,dist}/testing -> repository root.
const MIGRATE_SCRIPT = resolve(__dirname, '../../../../scripts/migrate.mjs');

export interface TestDatabase {
  url: string;
  pool: Pool;
  container: StartedPostgreSqlContainer;
  /** Closes the pool and stops the container. */
  stop(): Promise<void>;
}

export type MigrationCommand = ['up'] | ['down'] | ['down', number | 'all'];

/** Runs scripts/migrate.mjs (node-pg-migrate) against `url`, exactly like `npm run migrate`. */
export async function runMigrations(url: string, ...command: MigrationCommand): Promise<void> {
  await execFileAsync(process.execPath, [MIGRATE_SCRIPT, ...command.map(String)], {
    env: { ...process.env, DATABASE_URL: url },
  });
}

/** Starts a throwaway Postgres (Testcontainers) and, unless disabled, applies all migrations. */
export async function startTestDatabase(
  options: { migrate?: boolean } = {},
): Promise<TestDatabase> {
  const container = await new PostgreSqlContainer(TEST_POSTGRES_IMAGE).start();
  const url = container.getConnectionUri();
  try {
    if (options.migrate !== false) {
      await runMigrations(url, 'up');
    }
  } catch (error) {
    await container.stop();
    throw error;
  }
  const pool = createPool({
    connectionString: url,
    statementTimeoutMs: 30000,
    idleInTransactionSessionTimeoutMs: 60000,
  });
  return {
    url,
    pool,
    container,
    stop: async () => {
      await pool.end();
      await container.stop();
    },
  };
}
