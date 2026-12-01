import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { loadConfig } from '@ledger-agent/config';
import { createLogger } from '@ledger-agent/observability';
import { createApp } from './create-app';

describe('api app', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const config = loadConfig({
      MCP_DB_PASSWORD: 'test',
      MCP_DATABASE_URL: 'postgres://mcp_readonly:test@localhost:5432/ledger',
      ADMIN_API_KEY: 'test-admin-key',
      WEBHOOK_SIGNING_SECRET: 'test-webhook-secret',
    });
    app = await createApp(config, createLogger({ name: 'api-test', level: 'silent' }));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health responds 200 with status ok', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('unknown routes respond 404', async () => {
    const response = await app.inject({ method: 'GET', url: '/nope' });

    expect(response.statusCode).toBe(404);
  });
});
