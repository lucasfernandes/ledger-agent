import { NestFactory } from '@nestjs/core';
import { APP_CONFIG, type AppConfig, loadConfig } from '@ledger-agent/config';
import { WorkerModule } from './worker.module';

describe('WorkerModule', () => {
  it('boots a standalone application context exposing the config', async () => {
    const config = loadConfig({
      MCP_DB_PASSWORD: 'test',
      MCP_DATABASE_URL: 'postgres://mcp_readonly:test@localhost:5432/ledger',
      ADMIN_API_KEY: 'test-admin-key',
      WEBHOOK_SIGNING_SECRET: 'test-webhook-secret',
    });
    const app = await NestFactory.createApplicationContext(WorkerModule.register(config), {
      logger: false,
    });

    expect(app.get<AppConfig>(APP_CONFIG)).toBe(config);
    await app.close();
  });
});
