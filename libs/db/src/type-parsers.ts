import { types } from 'pg';

/** Postgres type OID of int8 / bigint. */
export const INT8_OID = 20;

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE = BigInt(Number.MIN_SAFE_INTEGER);

/**
 * Parses an int8 text value into a safe integer number (plan: "Type conventions").
 * Throws instead of silently losing precision. Event and entry ids must be selected
 * with `::text` and never reach this parser.
 */
export function parseInt8(value: string): number {
  const parsed = BigInt(value);
  if (parsed > MAX_SAFE || parsed < MIN_SAFE) {
    throw new RangeError(`int8 value ${value} is outside the safe integer range`);
  }
  return Number(parsed);
}

/** Registers the global pg type parsers. Idempotent. */
export function registerTypeParsers(): void {
  types.setTypeParser(INT8_OID, parseInt8);
}
