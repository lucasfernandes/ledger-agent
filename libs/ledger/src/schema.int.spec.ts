import { randomUUID } from 'node:crypto';
import { withTransaction } from '@ledger-agent/db';
import { runMigrations, startTestDatabase, type TestDatabase } from '@ledger-agent/db/testing';
import { resetDb } from '@ledger-agent/ledger/testing';
import type { Pool, PoolClient } from 'pg';
import { createAccount } from './accounts';
import { SYSTEM_ACCOUNT_CODES, SYSTEM_ACCOUNT_OWNER, seedSystemAccounts } from './system-accounts';

const LEDGER_TABLES = ['accounts', 'entries', 'transfers'];

async function publicTables(pool: Pool): Promise<string[]> {
  const { rows } = await pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
  );
  return rows.map((row) => row.tablename);
}

async function systemAccounts(pool: Pool): Promise<{ code: string; owner: string }[]> {
  const { rows } = await pool.query<{ code: string; owner: string }>(
    `SELECT code, owner FROM accounts WHERE kind = 'system' ORDER BY code`,
  );
  return rows;
}

const expectedSystemAccounts = Object.values(SYSTEM_ACCOUNT_CODES)
  .sort()
  .map((code) => ({ code, owner: SYSTEM_ACCOUNT_OWNER }));

/** Inserts a transfer and its entries with plain SQL, inside the caller's transaction. */
async function insertTransfer(
  client: PoolClient,
  legs: { accountId: string; amount: number }[],
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO transfers (idempotency_key, request_hash, kind)
     VALUES ($1, 'test-hash', 'transfer') RETURNING id`,
    [`test-${randomUUID()}`],
  );
  const transferId = rows[0]?.id ?? '';
  for (const leg of legs) {
    await client.query(
      'INSERT INTO entries (transfer_id, account_id, amount) VALUES ($1, $2, $3)',
      [transferId, leg.accountId, leg.amount],
    );
  }
  return transferId;
}

describe('ledger schema (integration)', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await startTestDatabase();
  }, 180_000);

  afterAll(async () => {
    await db?.stop();
  });

  describe('migration', () => {
    afterAll(async () => {
      // Leave the database migrated for the other suites in this file.
      await runMigrations(db.url, 'up');
      await resetDb(db.pool);
    });

    it('creates the ledger tables and both system accounts', async () => {
      expect(await publicTables(db.pool)).toEqual(expect.arrayContaining(LEDGER_TABLES));
      expect(await systemAccounts(db.pool)).toEqual(expectedSystemAccounts);
    });

    it('down drops everything it created, and up works again', async () => {
      await runMigrations(db.url, 'down', 'all');

      expect(await publicTables(db.pool)).toEqual(['pgmigrations']);
      const leftovers = await db.pool.query(
        `SELECT typname AS name FROM pg_type WHERE typname IN ('account_kind', 'transfer_kind')
         UNION ALL
         SELECT proname FROM pg_proc WHERE proname IN ('assert_transfer_balanced', 'forbid_mutation')`,
      );
      expect(leftovers.rows).toEqual([]);

      await runMigrations(db.url, 'up');
      expect(await systemAccounts(db.pool)).toEqual(expectedSystemAccounts);
    }, 60_000);
  });

  describe('seedSystemAccounts', () => {
    beforeEach(() => resetDb(db.pool));

    it('is idempotent', async () => {
      await seedSystemAccounts(db.pool);
      await seedSystemAccounts(db.pool);

      expect(await systemAccounts(db.pool)).toEqual(expectedSystemAccounts);
    });

    it('recreates a missing system account without touching the other', async () => {
      const before = await db.pool.query<{ id: string }>(
        `SELECT id FROM accounts WHERE code = $1`,
        [SYSTEM_ACCOUNT_CODES.providerClearing],
      );
      await db.pool.query(`DELETE FROM accounts WHERE code = $1`, [
        SYSTEM_ACCOUNT_CODES.adjustments,
      ]);

      await seedSystemAccounts(db.pool);

      expect(await systemAccounts(db.pool)).toEqual(expectedSystemAccounts);
      const after = await db.pool.query<{ id: string }>(`SELECT id FROM accounts WHERE code = $1`, [
        SYSTEM_ACCOUNT_CODES.providerClearing,
      ]);
      expect(after.rows).toEqual(before.rows);
    });
  });

  describe('invariants', () => {
    let ana: string;
    let bruno: string;

    beforeEach(async () => {
      await resetDb(db.pool);
      ana = (await createAccount(db.pool, 'Ana')).id;
      bruno = (await createAccount(db.pool, 'Bruno')).id;
    });

    it('commits a balanced transfer', async () => {
      await withTransaction(db.pool, (client) =>
        insertTransfer(client, [
          { accountId: ana, amount: 100 },
          { accountId: bruno, amount: -100 },
        ]),
      );

      const { rows } = await db.pool.query<{ count: number }>(
        'SELECT COUNT(*)::bigint AS count FROM entries',
      );
      expect(rows[0]?.count).toBe(2);
    });

    it('rejects an unbalanced transfer at commit, not at insert', async () => {
      const client = await db.pool.connect();
      try {
        await client.query('BEGIN');
        await insertTransfer(client, [
          { accountId: ana, amount: 100 },
          { accountId: bruno, amount: -99 },
        ]);
        // Both inserts succeeded: the constraint trigger is deferred until COMMIT.
        await expect(client.query('COMMIT')).rejects.toThrow(/transfer .* is not balanced/);
      } finally {
        client.release();
      }

      const { rows } = await db.pool.query<{ count: number }>(
        'SELECT COUNT(*)::bigint AS count FROM transfers',
      );
      expect(rows[0]?.count).toBe(0);
    });

    it('rejects a transfer with a single entry', async () => {
      await expect(
        withTransaction(db.pool, (client) =>
          insertTransfer(client, [{ accountId: ana, amount: 100 }]),
        ),
      ).rejects.toThrow(/is not balanced/);
    });

    describe('append-only tables', () => {
      let transferId: string;

      beforeEach(async () => {
        transferId = await withTransaction(db.pool, (client) =>
          insertTransfer(client, [
            { accountId: ana, amount: 100 },
            { accountId: bruno, amount: -100 },
          ]),
        );
      });

      it.each([
        [
          'UPDATE entries',
          'UPDATE entries SET amount = amount * 2 WHERE transfer_id = $1',
          'entries',
        ],
        ['DELETE entries', 'DELETE FROM entries WHERE transfer_id = $1', 'entries'],
        ['UPDATE transfers', `UPDATE transfers SET reference = 'x' WHERE id = $1`, 'transfers'],
        ['DELETE transfers', 'DELETE FROM transfers WHERE id = $1', 'transfers'],
      ])('%s fails', async (_name, sql, table) => {
        await expect(db.pool.query(sql, [transferId])).rejects.toThrow(
          `table ${table} is append-only`,
        );
      });
    });

    it('rejects an entry with amount 0', async () => {
      await expect(
        withTransaction(db.pool, (client) =>
          insertTransfer(client, [
            { accountId: ana, amount: 0 },
            { accountId: bruno, amount: 0 },
          ]),
        ),
      ).rejects.toMatchObject({ code: '23514' });
    });
  });

  describe('resetDb', () => {
    it('empties customer data, keeps the system accounts and restarts ids', async () => {
      await resetDb(db.pool);
      const ana = (await createAccount(db.pool, 'Ana')).id;
      const bruno = (await createAccount(db.pool, 'Bruno')).id;
      for (let i = 0; i < 3; i += 1) {
        await withTransaction(db.pool, (client) =>
          insertTransfer(client, [
            { accountId: ana, amount: 10 },
            { accountId: bruno, amount: -10 },
          ]),
        );
      }

      await resetDb(db.pool);

      const counts = await db.pool.query<{ customers: number; transfers: number; entries: number }>(
        `SELECT (SELECT COUNT(*) FROM accounts WHERE kind = 'customer')::bigint AS customers,
                (SELECT COUNT(*) FROM transfers)::bigint AS transfers,
                (SELECT COUNT(*) FROM entries)::bigint AS entries`,
      );
      expect(counts.rows[0]).toEqual({ customers: 0, transfers: 0, entries: 0 });
      expect(await systemAccounts(db.pool)).toEqual(expectedSystemAccounts);
      const migrations = await db.pool.query<{ count: number }>(
        'SELECT COUNT(*)::bigint AS count FROM pgmigrations',
      );
      expect(migrations.rows[0]?.count).toBeGreaterThan(0);

      const carol = (await createAccount(db.pool, 'Carol')).id;
      const dave = (await createAccount(db.pool, 'Dave')).id;
      await withTransaction(db.pool, (client) =>
        insertTransfer(client, [
          { accountId: carol, amount: 5 },
          { accountId: dave, amount: -5 },
        ]),
      );
      const ids = await db.pool.query<{ id: string }>(
        'SELECT id::text AS id FROM entries ORDER BY id',
      );
      expect(ids.rows.map((row) => row.id)).toEqual(['1', '2']);
    });
  });
});
