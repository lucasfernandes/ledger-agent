import { Pool } from 'pg';
import { registerTypeParsers } from './type-parsers';

export interface CreatePoolOptions {
  connectionString: string;
  /** Session `statement_timeout`, in milliseconds. */
  statementTimeoutMs: number;
  /** Session `idle_in_transaction_session_timeout`, in milliseconds. */
  idleInTransactionSessionTimeoutMs: number;
  max?: number;
  applicationName?: string;
}

/** Creates a pg Pool with the session timeouts applied and the global type parsers registered. */
export function createPool(options: CreatePoolOptions): Pool {
  registerTypeParsers();
  return new Pool({
    connectionString: options.connectionString,
    statement_timeout: options.statementTimeoutMs,
    idle_in_transaction_session_timeout: options.idleInTransactionSessionTimeoutMs,
    max: options.max,
    application_name: options.applicationName,
  });
}
