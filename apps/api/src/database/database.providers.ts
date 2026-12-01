import { Inject, Injectable, type OnApplicationShutdown, type Provider } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '@ledger-agent/config';
import { createPool } from '@ledger-agent/db';
import type { Pool } from 'pg';

/** Injection token for the API's pg Pool. */
export const DB_POOL = Symbol('DB_POOL');

export const dbPoolProvider: Provider = {
  provide: DB_POOL,
  inject: [APP_CONFIG],
  useFactory: (config: AppConfig): Pool =>
    createPool({
      connectionString: config.DATABASE_URL,
      statementTimeoutMs: config.PG_STATEMENT_TIMEOUT_MS,
      idleInTransactionSessionTimeoutMs: config.PG_IDLE_IN_TX_TIMEOUT_MS,
      applicationName: 'ledger-agent-api',
    }),
};

/** Closes the pool when the application shuts down. */
@Injectable()
export class DbPoolShutdown implements OnApplicationShutdown {
  constructor(@Inject(DB_POOL) private readonly pool: Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
