import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { createPool } from './pool';
import { withTransaction } from './transaction';

describe('db (integration)', () => {
  let container: StartedPostgreSqlContainer;
  let pool: Pool;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:pg16').start();
    pool = createPool({
      connectionString: container.getConnectionUri(),
      statementTimeoutMs: 30000,
      idleInTransactionSessionTimeoutMs: 60000,
    });
    await pool.query('CREATE TABLE scratch (id int PRIMARY KEY)');
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await container?.stop();
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE scratch');
  });

  async function scratchIds(): Promise<number[]> {
    const { rows } = await pool.query<{ id: number }>('SELECT id FROM scratch ORDER BY id');
    return rows.map((row) => row.id);
  }

  describe('createPool', () => {
    it('applies the session timeouts', async () => {
      const statement = await pool.query<{ statement_timeout: string }>('SHOW statement_timeout');
      const idle = await pool.query<{ idle_in_transaction_session_timeout: string }>(
        'SHOW idle_in_transaction_session_timeout',
      );

      expect(statement.rows[0]?.statement_timeout).toBe('30s');
      expect(idle.rows[0]?.idle_in_transaction_session_timeout).toBe('1min');
    });

    it('returns int8 as a number', async () => {
      const { rows } = await pool.query<{ value: unknown }>(
        'SELECT 9007199254740991::int8 AS value',
      );

      expect(rows[0]?.value).toBe(Number.MAX_SAFE_INTEGER);
    });

    it('rejects int8 values above Number.MAX_SAFE_INTEGER', async () => {
      await expect(pool.query('SELECT 9007199254740992::int8 AS value')).rejects.toThrow(
        RangeError,
      );
    });
  });

  describe('withTransaction', () => {
    it('commits and returns the callback result', async () => {
      const result = await withTransaction(pool, async (client) => {
        await client.query('INSERT INTO scratch (id) VALUES (1), (2)');
        return 'done';
      });

      expect(result).toBe('done');
      expect(await scratchIds()).toEqual([1, 2]);
    });

    it('rolls back and rethrows when the callback fails', async () => {
      const failure = new Error('boom');

      await expect(
        withTransaction(pool, async (client) => {
          await client.query('INSERT INTO scratch (id) VALUES (1)');
          throw failure;
        }),
      ).rejects.toBe(failure);
      expect(await scratchIds()).toEqual([]);
    });

    it('rolls back when a statement fails', async () => {
      await expect(
        withTransaction(pool, async (client) => {
          await client.query('INSERT INTO scratch (id) VALUES (1)');
          await client.query('INSERT INTO scratch (id) VALUES (1)');
        }),
      ).rejects.toThrow(/duplicate key/);
      expect(await scratchIds()).toEqual([]);
    });

    it('releases the client on success and on failure', async () => {
      await withTransaction(pool, () => Promise.resolve(undefined));
      await withTransaction(pool, () => Promise.reject(new Error('boom'))).catch(() => undefined);

      expect(pool.totalCount).toBe(pool.idleCount);
      expect(pool.waitingCount).toBe(0);
    });
  });
});
