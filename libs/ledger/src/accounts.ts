import type { Queryable } from '@ledger-agent/db';
import { NotFoundError } from './errors';
import {
  type Account,
  type AccountKind,
  type Balance,
  type Entry,
  type EntryId,
  LEDGER_CURRENCY,
  type TransferKind,
} from './types';

export const ENTRIES_DEFAULT_LIMIT = 50;
export const ENTRIES_MAX_LIMIT = 100;

const ACCOUNT_RESOURCE = 'account';
const ENTRY_ID_PATTERN = /^[1-9][0-9]{0,18}$/;
const BIGINT_MAX = 9223372036854775807n;

/** True when `value` is a valid entry id: a positive bigint in decimal, as a string. */
export function isEntryId(value: string): boolean {
  return ENTRY_ID_PATTERN.test(value) && BigInt(value) <= BIGINT_MAX;
}

interface AccountRow {
  id: string;
  owner: string;
  kind: AccountKind;
  currency: string;
  created_at: Date;
}

interface EntryRow {
  id: string;
  transfer_id: string;
  kind: TransferKind;
  reference: string | null;
  amount: number;
  created_at: Date;
}

/** Creates a customer account in USD. */
export async function createAccount(db: Queryable, owner: string): Promise<Account> {
  const { rows } = await db.query<AccountRow>(
    `INSERT INTO accounts (owner, kind, currency)
     VALUES ($1, 'customer', $2)
     RETURNING id, owner, kind, currency, created_at`,
    [owner, LEDGER_CURRENCY],
  );
  const row = rows[0];
  if (row === undefined) {
    throw new Error('INSERT INTO accounts returned no row');
  }
  return {
    id: row.id,
    owner: row.owner,
    kind: row.kind,
    currency: row.currency,
    createdAt: row.created_at,
  };
}

/** Balance = SUM(amount) of the account's entries; 0 when there are none. */
export async function getBalance(db: Queryable, accountId: string): Promise<Balance> {
  const { rows } = await db.query<{ balance: number; currency: string }>(
    `SELECT a.currency,
            (SELECT COALESCE(SUM(e.amount), 0) FROM entries e WHERE e.account_id = a.id)::bigint
              AS balance
     FROM accounts a
     WHERE a.id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (row === undefined) {
    throw new NotFoundError(ACCOUNT_RESOURCE, accountId);
  }
  return { balance: row.balance, currency: row.currency };
}

/**
 * Entries of an account, newest first (id desc). `beforeId` returns only entries with a
 * smaller id (keyset pagination). `limit` must be an integer from 1 to ENTRIES_MAX_LIMIT.
 */
export async function listEntries(
  db: Queryable,
  accountId: string,
  limit: number = ENTRIES_DEFAULT_LIMIT,
  beforeId?: EntryId,
): Promise<Entry[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > ENTRIES_MAX_LIMIT) {
    throw new RangeError(`limit must be an integer from 1 to ${ENTRIES_MAX_LIMIT}`);
  }
  if (beforeId !== undefined && !isEntryId(beforeId)) {
    throw new RangeError('beforeId must be a positive integer string');
  }

  const account = await db.query('SELECT 1 FROM accounts WHERE id = $1', [accountId]);
  if (account.rowCount === 0) {
    throw new NotFoundError(ACCOUNT_RESOURCE, accountId);
  }

  const { rows } = await db.query<EntryRow>(
    `SELECT e.id::text AS id, e.transfer_id, t.kind, t.reference, e.amount, t.created_at
     FROM entries e
     JOIN transfers t ON t.id = e.transfer_id
     WHERE e.account_id = $1 AND ($2::bigint IS NULL OR e.id < $2::bigint)
     ORDER BY e.id DESC
     LIMIT $3`,
    [accountId, beforeId ?? null, limit],
  );
  return rows.map((row) => ({
    id: row.id,
    transferId: row.transfer_id,
    kind: row.kind,
    reference: row.reference,
    amount: row.amount,
    createdAt: row.created_at,
  }));
}
