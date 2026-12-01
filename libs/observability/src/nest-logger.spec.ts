import { Writable } from 'node:stream';
import pino from 'pino';
import { PinoNestLogger } from './nest-logger';

function captureLogger(): { logger: PinoNestLogger; lines: () => Record<string, unknown>[] } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  const logger = new PinoNestLogger(pino({ level: 'trace' }, stream));
  return {
    logger,
    lines: () =>
      chunks
        .join('')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe('PinoNestLogger', () => {
  it('writes the message and the Nest context as structured fields', () => {
    const { logger, lines } = captureLogger();

    logger.log('Mapped {/health, GET} route', 'RouterExplorer');

    expect(lines()).toEqual([
      expect.objectContaining({
        level: 30,
        msg: 'Mapped {/health, GET} route',
        context: 'RouterExplorer',
      }),
    ]);
  });

  it('keeps the stack trace passed to error', () => {
    const { logger, lines } = captureLogger();

    logger.error('boom', 'Error: boom\n    at x', 'ExceptionHandler');

    expect(lines()).toEqual([
      expect.objectContaining({
        level: 50,
        msg: 'boom',
        stack: 'Error: boom\n    at x',
        context: 'ExceptionHandler',
      }),
    ]);
  });

  it('serializes Error instances and non-string messages', () => {
    const { logger, lines } = captureLogger();

    logger.warn(new Error('bad'));
    logger.verbose({ step: 1 });

    const [errorLine, objectLine] = lines();
    expect(errorLine).toEqual(expect.objectContaining({ level: 40, msg: 'bad' }));
    expect(errorLine?.err).toEqual(expect.objectContaining({ message: 'bad' }));
    expect(objectLine).toEqual(expect.objectContaining({ level: 10, data: { step: 1 } }));
  });
});
