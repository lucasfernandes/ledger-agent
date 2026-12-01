import pino, { type Logger } from 'pino';

export type { Logger } from 'pino';

export interface CreateLoggerOptions {
  /** Service name, added to every log line. */
  name: string;
  level?: pino.LevelWithSilent;
  /** Use 'stderr' for stdio processes (MCP) where stdout carries the protocol. */
  destination?: 'stdout' | 'stderr';
}

/** Header paths that must never reach the logs. */
const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers["x-api-key"]',
  'req.headers["x-signature"]',
];

/** Structured JSON logger (pino), written synchronously so fatal logs survive process.exit. */
export function createLogger(options: CreateLoggerOptions): Logger {
  const fd = options.destination === 'stderr' ? 2 : 1;
  return pino(
    {
      name: options.name,
      level: options.level ?? 'info',
      redact: { paths: REDACTED_PATHS, censor: '[redacted]' },
    },
    pino.destination({ dest: fd, sync: true }),
  );
}
