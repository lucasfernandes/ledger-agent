-- Up Migration

-- Ledger part of docs/plan.en-US.md section 7, copied verbatim.

CREATE TYPE account_kind AS ENUM ('customer', 'system');

CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE,                       -- system accounts only: 'provider_clearing', 'adjustments'
  owner text NOT NULL,
  kind account_kind NOT NULL DEFAULT 'customer',
  currency char(3) NOT NULL DEFAULT 'USD',
  created_at timestamptz NOT NULL DEFAULT now()
);
-- the migration creates the two system accounts (provider_clearing, adjustments) through seedSystemAccounts(),
-- which the tests also call after cleaning the database

CREATE TYPE transfer_kind AS ENUM ('transfer', 'deposit', 'adjustment', 'refund');

CREATE TABLE transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE,
  request_hash text NOT NULL,
  kind transfer_kind NOT NULL,
  reference text,                         -- provider_ref on deposits, refunds and discrepancy adjustments
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX transfers_reference_idx ON transfers (reference);

CREATE TABLE entries (
  id bigserial PRIMARY KEY,
  transfer_id uuid NOT NULL REFERENCES transfers(id),
  account_id uuid NOT NULL REFERENCES accounts(id),
  amount bigint NOT NULL,                 -- cents (smallest unit; 100 = US$ 1.00); debit is negative
  CHECK (amount <> 0)
);
CREATE INDEX entries_account_idx ON entries (account_id, id);
CREATE INDEX entries_transfer_idx ON entries (transfer_id);

-- the sum of each transfer = 0 (checked at commit)
CREATE FUNCTION assert_transfer_balanced() RETURNS trigger AS $$
BEGIN
  IF (SELECT COALESCE(SUM(amount), 0) FROM entries WHERE transfer_id = NEW.transfer_id) <> 0 THEN
    RAISE EXCEPTION 'transfer % is not balanced', NEW.transfer_id;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER entries_balanced
  AFTER INSERT ON entries DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION assert_transfer_balanced();

-- entries and transfers are immutable
CREATE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'table % is append-only', TG_TABLE_NAME; END $$ LANGUAGE plpgsql;
CREATE TRIGGER entries_immutable BEFORE UPDATE OR DELETE ON entries
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER transfers_immutable BEFORE UPDATE OR DELETE ON transfers
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
-- TRUNCATE does not fire these row-level triggers; see "Test cleanup" in section 19

-- System accounts. Mirrors seedSystemAccounts() in libs/ledger (SYSTEM_ACCOUNT_CODES is the
-- source of truth; an integration test checks that both stay in sync).
INSERT INTO accounts (code, owner, kind)
VALUES ('provider_clearing', 'system', 'system'),
       ('adjustments', 'system', 'system')
ON CONFLICT (code) DO NOTHING;

-- Down Migration

DROP TABLE entries;
DROP TABLE transfers;
DROP TABLE accounts;
DROP FUNCTION forbid_mutation();
DROP FUNCTION assert_transfer_balanced();
DROP TYPE transfer_kind;
DROP TYPE account_kind;
