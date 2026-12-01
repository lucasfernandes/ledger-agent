import { NestFactory } from '@nestjs/core';
import { ConfigError, loadConfig } from '@ledger-agent/config';
import { createLogger, PinoNestLogger } from '@ledger-agent/observability';
import { WorkerModule } from './worker.module';

const logger = createLogger({ name: 'worker' });

async function main(): Promise<void> {
  const config = loadConfig();
  const app = await NestFactory.createApplicationContext(WorkerModule.register(config), {
    logger: new PinoNestLogger(logger),
  });
  app.enableShutdownHooks();
  logger.info('worker started');
  // TODO(slice 2): start the consumers; until then there is nothing to run.
  logger.info('no consumers registered yet; shutting down');
  await app.close();
}

main().catch((error: unknown) => {
  if (error instanceof ConfigError) {
    logger.fatal({ issues: error.issues }, error.message);
  } else {
    logger.fatal({ err: error }, 'worker failed');
  }
  process.exit(1);
});
