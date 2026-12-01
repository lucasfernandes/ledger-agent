import { withTransaction } from '@ledger-agent/db';
import type { Pool } from 'pg';
import { seedSystemAccounts } from '../system-accounts';

/** node-pg-migrate's bookkeeping table (scripts/migrate.mjs); never truncated. */
const MIGRATIONS_TABLE = 'pgmigrations';

/**
 * Test cleanup (plan section 19): truncates every table in the public schema except the
 * migrations table, restarting identities, then re-seeds the system accounts. Tables are
 * discovered from pg_tables, so later migrations are covered automatically.
 */
export async function resetDb(pool: Pool): Promise<void> {
  await withTransaction(pool, async (client) => {
    const { rows } = await client.query<{ name: string }>(
      `SELECT format('%I.%I', schemaname, tablename) AS name
       FROM pg_tables
       WHERE schemaname = 'public' AND tablename <> $1
       ORDER BY tablename`,
      [MIGRATIONS_TABLE],
    );
    if (rows.length > 0) {
      const tables = rows.map((row) => row.name).join(', ');
      await client.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
    }
    await seedSystemAccounts(client);
  });
}
