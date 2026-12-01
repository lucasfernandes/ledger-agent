import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { AppConfig } from '@ledger-agent/config';
import { type Logger, PinoNestLogger } from '@ledger-agent/observability';
import { AppModule } from './app.module';

/** Builds the Fastify-based Nest app. `rawBody` is required for webhook signature checks. */
export async function createApp(
  config: AppConfig,
  logger: Logger,
): Promise<NestFastifyApplication> {
  return NestFactory.create<NestFastifyApplication>(
    AppModule.register(config),
    new FastifyAdapter({ loggerInstance: logger }),
    { rawBody: true, logger: new PinoNestLogger(logger) },
  );
}
