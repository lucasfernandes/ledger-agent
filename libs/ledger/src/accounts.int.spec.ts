import { randomUUID } from 'node:crypto';
import { withTransaction } from '@ledger-agent/db';
import { startTestDatabase, type TestDatabase } from '@ledger-agent/db/testing';
import { resetDb } from '@ledger-agent/ledger/testing';
import { createAccount, getBalance, listEntries } from './accounts';
import { NotFoundError } from './errors';
import { SYSTEM_ACCOUNT_CODES } from './system-accounts';

const MISSING_ACCOUNT = '00000000-0000-4000-8000-000000000000';

describe('account services (integration)', () => {
  let db: TestDatabase;

  /** Inserts a balanced transfer with plain SQL (this slice has no transfer service). */
  async function transfer(
    legs: { accountId: string; amount: number }[],
    kind = 'transfer',
    reference: string | null = null,
  ): Promise<string> {
    return withTransaction(db.pool, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO transfers (idempotency_key, request_hash, kind, reference)
         VALUES ($1, 'test-hash', $2, $3) RETURNING id`,
        [`test-${randomUUID()}`, kind, reference],
      );
      const transferId = rows[0]?.id ?? '';
      for (const leg of legs) {
        await client.query(
          'INSERT INTO entries (transfer_id, account_id, amount) VALUES ($1, $2, $3)',
          [transferId, leg.accountId, leg.amount],
        );
      }
      return transferId;
    });
  }

  async function systemAccountId(code: string): Promise<string> {
    const { rows } = await db.pool.query<{ id: string }>(
      'SELECT id FROM accounts WHERE code = $1',
      [code],
    );
    return rows[0]?.id ?? '';
  }

  beforeAll(async () => {
    db = await startTestDatabase();
  }, 180_000);

  afterAll(async () => {
    await db?.stop();
  });

  beforeEach(() => resetDb(db.pool));

  describe('createAccount', () => {
    it('creates a customer account in USD', async () => {
      const account = await createAccount(db.pool, 'Ana');

      expect(account).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
        owner: 'Ana',
        kind: 'customer',
        currency: 'USD',
        createdAt: expect.any(Date) as unknown,
      });
    });
  });

  describe('getBalance', () => {
    it('is 0 for an account without entries', async () => {
      const { id } = await createAccount(db.pool, 'Ana');

      expect(await getBalance(db.pool, id)).toEqual({ balance: 0, currency: 'USD' });
    });

    it('sums the entries as a number of cents, negative for system accounts', async () => {
      const { id } = await createAccount(db.pool, 'Ana');
      const clearing = await systemAccountId(SYSTEM_ACCOUNT_CODES.providerClearing);
      await transfer([
        { accountId: id, amount: 10_000 },
        { accountId: clearing, amount: -10_000 },
      ]);
      await transfer([
        { accountId: id, amount: -2_550 },
        { accountId: clearing, amount: 2_550 },
      ]);

      expect(await getBalance(db.pool, id)).toEqual({ balance: 7_450, currency: 'USD' });
      expect(await getBalance(db.pool, clearing)).toEqual({ balance: -7_450, currency: 'USD' });
    });

    it('throws NotFoundError for an unknown account', async () => {
      await expect(getBalance(db.pool, MISSING_ACCOUNT)).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('listEntries', () => {
    let ana: string;
    let clearing: string;

    beforeEach(async () => {
      ana = (await createAccount(db.pool, 'Ana')).id;
      clearing = await systemAccountId(SYSTEM_ACCOUNT_CODES.providerClearing);
    });

    async function deposits(count: number): Promise<void> {
      for (let i = 1; i <= count; i += 1) {
        await transfer(
          [
            { accountId: ana, amount: i },
            { accountId: clearing, amount: -i },
          ],
          'deposit',
          `pay_${i}`,
        );
      }
    }

    it('returns an empty list for an account without entries', async () => {
      expect(await listEntries(db.pool, ana)).toEqual([]);
    });

    it('returns entries newest first with string ids and transfer fields', async () => {
      const transferId = await transfer(
        [
          { accountId: ana, amount: 500 },
          { accountId: clearing, amount: -500 },
        ],
        'deposit',
        'pay_123',
      );
      await deposits(1);

      const entries = await listEntries(db.pool, ana);

      expect(entries).toHaveLength(2);
      expect(entries[1]).toEqual({
        id: expect.stringMatching(/^[0-9]+$/) as unknown,
        transferId,
        kind: 'deposit',
        reference: 'pay_123',
        amount: 500,
        createdAt: expect.any(Date) as unknown,
      });
      expect(BigInt(entries[0]?.id ?? 0)).toBeGreaterThan(BigInt(entries[1]?.id ?? 0));
      expect(entries.every((entry) => typeof entry.id === 'string')).toBe(true);
    });

    it('only returns entries of the requested account', async () => {
      await deposits(2);

      const entries = await listEntries(db.pool, ana);

      expect(entries.map((entry) => entry.amount)).toEqual([2, 1]);
    });

    it('paginates with limit and beforeId', async () => {
      await deposits(5);

      const firstPage = await listEntries(db.pool, ana, 2);
      const secondPage = await listEntries(db.pool, ana, 2, firstPage.at(-1)?.id);
      const lastPage = await listEntries(db.pool, ana, 2, secondPage.at(-1)?.id);
      const afterLast = await listEntries(db.pool, ana, 2, lastPage.at(-1)?.id);

      expect(firstPage.map((entry) => entry.amount)).toEqual([5, 4]);
      expect(secondPage.map((entry) => entry.amount)).toEqual([3, 2]);
      expect(lastPage.map((entry) => entry.amount)).toEqual([1]);
      expect(afterLast).toEqual([]);
    });

    it('defaults to 50 entries and accepts up to 100', async () => {
      await deposits(101);

      expect(await listEntries(db.pool, ana)).toHaveLength(50);
      expect(await listEntries(db.pool, ana, 100)).toHaveLength(100);
    }, 60_000);

    it.each([0, 101, 1.5, Number.NaN])('rejects limit %s', async (limit) => {
      await expect(listEntries(db.pool, ana, limit)).rejects.toBeInstanceOf(RangeError);
    });

    it.each(['0', '-1', 'abc', '1.5', '9223372036854775808'])(
      'rejects beforeId %s',
      async (beforeId) => {
        await expect(listEntries(db.pool, ana, 10, beforeId)).rejects.toBeInstanceOf(RangeError);
      },
    );

    it('throws NotFoundError for an unknown account', async () => {
      await expect(listEntries(db.pool, MISSING_ACCOUNT)).rejects.toBeInstanceOf(NotFoundError);
    });
  });
});
