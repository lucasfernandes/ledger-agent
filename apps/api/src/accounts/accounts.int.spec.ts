import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { loadConfig } from '@ledger-agent/config';
import { withTransaction } from '@ledger-agent/db';
import { startTestDatabase, type TestDatabase } from '@ledger-agent/db/testing';
import { SYSTEM_ACCOUNT_CODES } from '@ledger-agent/ledger';
import { resetDb } from '@ledger-agent/ledger/testing';
import { createLogger } from '@ledger-agent/observability';
import { createApp } from '../create-app';

const MISSING_ACCOUNT = '00000000-0000-4000-8000-000000000000';

interface EntryBody {
  id: string;
  transferId: string;
  kind: string;
  reference: string | null;
  amount: number;
  createdAt: string;
}

describe('account endpoints (integration)', () => {
  let db: TestDatabase;
  let app: NestFastifyApplication;
  let clearing: string;

  beforeAll(async () => {
    db = await startTestDatabase();
    const config = loadConfig({
      DATABASE_URL: db.url,
      MCP_DB_PASSWORD: 'test',
      MCP_DATABASE_URL: 'postgres://mcp_readonly:test@localhost:5432/ledger',
      ADMIN_API_KEY: 'test-admin-key',
      WEBHOOK_SIGNING_SECRET: 'test-webhook-secret',
    });
    app = await createApp(config, createLogger({ name: 'api-test', level: 'silent' }));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await db?.stop();
  });

  beforeEach(async () => {
    await resetDb(db.pool);
    const { rows } = await db.pool.query<{ id: string }>(
      'SELECT id FROM accounts WHERE code = $1',
      [SYSTEM_ACCOUNT_CODES.providerClearing],
    );
    clearing = rows[0]?.id ?? '';
  });

  async function createAccount(owner: string): Promise<string> {
    const response = await app.inject({ method: 'POST', url: '/accounts', payload: { owner } });
    return response.json<{ id: string }>().id;
  }

  /** Deposits 1..count cents into the account, one transfer each, with plain SQL. */
  async function deposits(accountId: string, count: number): Promise<void> {
    for (let i = 1; i <= count; i += 1) {
      await withTransaction(db.pool, async (client) => {
        const { rows } = await client.query<{ id: string }>(
          `INSERT INTO transfers (idempotency_key, request_hash, kind, reference)
           VALUES ($1, 'test-hash', 'deposit', $2) RETURNING id`,
          [`test-${randomUUID()}`, `pay_${i}`],
        );
        await client.query(
          `INSERT INTO entries (transfer_id, account_id, amount) VALUES ($1, $2, $3), ($1, $4, $5)`,
          [rows[0]?.id, accountId, i, clearing, -i],
        );
      });
    }
  }

  describe('POST /accounts', () => {
    it('responds 201 with the id of a new customer account', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/accounts',
        payload: { owner: 'Ana' },
      });

      expect(response.statusCode).toBe(201);
      const { id } = response.json<{ id: string }>();
      expect(Object.keys(response.json<object>())).toEqual(['id']);
      const { rows } = await db.pool.query(
        'SELECT owner, kind, currency FROM accounts WHERE id = $1',
        [id],
      );
      expect(rows).toEqual([{ owner: 'Ana', kind: 'customer', currency: 'USD' }]);
    });

    it('stores the owner without surrounding whitespace', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/accounts',
        payload: { owner: '  Ana  ' },
      });

      expect(response.statusCode).toBe(201);
      const { rows } = await db.pool.query('SELECT owner FROM accounts WHERE id = $1', [
        response.json<{ id: string }>().id,
      ]);
      expect(rows).toEqual([{ owner: 'Ana' }]);
    });

    it('accepts 120 characters after trimming', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/accounts',
        payload: { owner: `  ${'a'.repeat(120)}  ` },
      });

      expect(response.statusCode).toBe(201);
    });

    it('accepts an owner of 120 characters', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/accounts',
        payload: { owner: 'a'.repeat(120) },
      });

      expect(response.statusCode).toBe(201);
    });

    it.each([
      ['an empty owner', { owner: '' }],
      ['a whitespace-only owner', { owner: '   ' }],
      ['an owner over 120 characters', { owner: 'a'.repeat(121) }],
      ['a missing owner', {}],
      ['a non-string owner', { owner: 42 }],
    ])('responds 400 for %s', async (_case, payload) => {
      const response = await app.inject({ method: 'POST', url: '/accounts', payload });

      expect(response.statusCode).toBe(400);
      const body = response.json<{ message: string; issues: unknown[] }>();
      expect(body.message).toBe('Validation failed');
      expect(body.issues.length).toBeGreaterThan(0);
    });
  });

  describe('GET /accounts/:id/balance', () => {
    it('responds 200 with balance 0 for an account without entries', async () => {
      const id = await createAccount('Ana');

      const response = await app.inject({ method: 'GET', url: `/accounts/${id}/balance` });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ balance: 0, currency: 'USD' });
    });

    it('responds with the sum of the entries in cents', async () => {
      const id = await createAccount('Ana');
      await deposits(id, 3);

      const response = await app.inject({ method: 'GET', url: `/accounts/${id}/balance` });

      expect(response.json()).toEqual({ balance: 6, currency: 'USD' });
    });

    it('responds 404 for an unknown account', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/accounts/${MISSING_ACCOUNT}/balance`,
      });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({
        statusCode: 404,
        error: 'Not Found',
        message: `account ${MISSING_ACCOUNT} not found`,
      });
    });

    it('responds 400 for an invalid uuid', async () => {
      const response = await app.inject({ method: 'GET', url: '/accounts/not-a-uuid/balance' });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('GET /accounts/:id/entries', () => {
    it('responds 200 with an empty list for an account without entries', async () => {
      const id = await createAccount('Ana');

      const response = await app.inject({ method: 'GET', url: `/accounts/${id}/entries` });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual([]);
    });

    it('lists entries newest first with string ids', async () => {
      const id = await createAccount('Ana');
      await deposits(id, 2);

      const response = await app.inject({ method: 'GET', url: `/accounts/${id}/entries` });

      const entries = response.json<EntryBody[]>();
      expect(entries.map((entry) => entry.amount)).toEqual([2, 1]);
      expect(entries[0]).toEqual({
        id: expect.stringMatching(/^[0-9]+$/) as unknown,
        transferId: expect.any(String) as unknown,
        kind: 'deposit',
        reference: 'pay_2',
        amount: 2,
        createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) as unknown,
      });
    });

    it('paginates with limit and before_id', async () => {
      const id = await createAccount('Ana');
      await deposits(id, 5);

      const first = await app.inject({ method: 'GET', url: `/accounts/${id}/entries?limit=2` });
      const lastId = first.json<EntryBody[]>().at(-1)?.id ?? '';
      const second = await app.inject({
        method: 'GET',
        url: `/accounts/${id}/entries?limit=2&before_id=${lastId}`,
      });

      expect(first.json<EntryBody[]>().map((entry) => entry.amount)).toEqual([5, 4]);
      expect(second.statusCode).toBe(200);
      expect(second.json<EntryBody[]>().map((entry) => entry.amount)).toEqual([3, 2]);
    });

    it('returns 50 entries by default and up to limit=100', async () => {
      const id = await createAccount('Ana');
      await deposits(id, 101);

      const byDefault = await app.inject({ method: 'GET', url: `/accounts/${id}/entries` });
      const max = await app.inject({ method: 'GET', url: `/accounts/${id}/entries?limit=100` });

      expect(byDefault.json<EntryBody[]>()).toHaveLength(50);
      expect(max.json<EntryBody[]>()).toHaveLength(100);
    }, 60_000);

    it.each([
      ['limit above 100', 'limit=101'],
      ['limit 0', 'limit=0'],
      ['a non-numeric limit', 'limit=abc'],
      ['a fractional limit', 'limit=1.5'],
      ['a non-numeric before_id', 'before_id=abc'],
      ['before_id 0', 'before_id=0'],
      ['before_id above the bigint range', 'before_id=9223372036854775808'],
    ])('responds 400 for %s', async (_case, query) => {
      const id = await createAccount('Ana');

      const response = await app.inject({ method: 'GET', url: `/accounts/${id}/entries?${query}` });

      expect(response.statusCode).toBe(400);
    });

    it('responds 404 for an unknown account', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/accounts/${MISSING_ACCOUNT}/entries`,
      });

      expect(response.statusCode).toBe(404);
    });

    it('responds 400 for an invalid uuid', async () => {
      const response = await app.inject({ method: 'GET', url: '/accounts/123/entries' });

      expect(response.statusCode).toBe(400);
    });
  });
});
