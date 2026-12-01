import type { Queryable } from '@ledger-agent/db';

/**
 * Codes of the system accounts (plan section 8). Source of truth for the codes: the ledger
 * migration mirrors them in SQL, and an integration test checks both stay in sync.
 */
export const SYSTEM_ACCOUNT_CODES = {
  providerClearing: 'provider_clearing',
  adjustments: 'adjustments',
} as const;

export type SystemAccountCode = (typeof SYSTEM_ACCOUNT_CODES)[keyof typeof SYSTEM_ACCOUNT_CODES];

export const SYSTEM_ACCOUNT_OWNER = 'system';

/** Inserts the system accounts that do not exist yet. Idempotent. */
export async function seedSystemAccounts(db: Queryable): Promise<void> {
  await db.query(
    `INSERT INTO accounts (code, owner, kind)
     SELECT code, $2, 'system' FROM unnest($1::text[]) AS code
     ON CONFLICT (code) DO NOTHING`,
    [Object.values(SYSTEM_ACCOUNT_CODES), SYSTEM_ACCOUNT_OWNER],
  );
}
