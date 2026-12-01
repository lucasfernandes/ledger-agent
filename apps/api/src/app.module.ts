import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { APP_CONFIG, type AppConfig } from '@ledger-agent/config';
import { AccountsController } from './accounts/accounts.controller';
import { NotFoundErrorFilter } from './common/not-found.filter';
import { DbPoolShutdown, dbPoolProvider } from './database/database.providers';
import { HealthController } from './health/health.controller';

@Module({})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController, AccountsController],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        dbPoolProvider,
        DbPoolShutdown,
        { provide: APP_FILTER, useClass: NotFoundErrorFilter },
      ],
    };
  }
}
