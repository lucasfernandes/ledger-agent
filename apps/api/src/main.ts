import { ConfigError, loadConfig } from '@ledger-agent/config';
import { createLogger } from '@ledger-agent/observability';
import { createApp } from './create-app';

// The plan does not define a port variable; 3000 is the Nest default.
const PORT = 3000;
const HOST = '0.0.0.0';

const logger = createLogger({ name: 'api' });

async function main(): Promise<void> {
  const config = loadConfig();
  const app = await createApp(config, logger);
  app.enableShutdownHooks();
  await app.listen({ port: PORT, host: HOST });
}

main().catch((error: unknown) => {
  if (error instanceof ConfigError) {
    logger.fatal({ issues: error.issues }, error.message);
  } else {
    logger.fatal({ err: error }, 'api failed to start');
  }
  process.exit(1);
});
