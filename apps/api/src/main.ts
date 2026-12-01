import { ConfigError, loadConfig } from '@ledger-agent/config';
import { createLogger } from '@ledger-agent/observability';
import { createApp } from './create-app';

const logger = createLogger({ name: 'api' });

async function main(): Promise<void> {
  const config = loadConfig();
  const app = await createApp(config, logger);
  app.enableShutdownHooks();
  await app.listen({ port: config.API_PORT, host: config.API_HOST });
}

main().catch((error: unknown) => {
  if (error instanceof ConfigError) {
    logger.fatal({ issues: error.issues }, error.message);
  } else {
    logger.fatal({ err: error }, 'api failed to start');
  }
  process.exit(1);
});
