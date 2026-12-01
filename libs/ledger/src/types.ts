export type AccountKind = 'customer' | 'system';
export type TransferKind = 'transfer' | 'deposit' | 'adjustment' | 'refund';

/** bigserial ids of entries travel as strings (plan: "Type conventions"). */
export type EntryId = string;

/** The single supported currency (plan section 8). */
export const LEDGER_CURRENCY = 'USD';

export interface Account {
  id: string;
  owner: string;
  kind: AccountKind;
  currency: string;
  createdAt: Date;
}

export interface Balance {
  /** Integer cents. */
  balance: number;
  currency: string;
}

export interface Entry {
  id: EntryId;
  transferId: string;
  kind: TransferKind;
  reference: string | null;
  /** Integer cents; debits are negative. */
  amount: number;
  createdAt: Date;
}
