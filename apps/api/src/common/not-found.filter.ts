import { type ArgumentsHost, Catch, type ExceptionFilter, HttpStatus } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { NotFoundError } from '@ledger-agent/ledger';

/** Maps the ledger's NotFoundError to 404, in the same body shape as Nest's NotFoundException. */
@Catch(NotFoundError)
export class NotFoundErrorFilter implements ExceptionFilter<NotFoundError> {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(error: NotFoundError, host: ArgumentsHost): void {
    const response: unknown = host.switchToHttp().getResponse();
    this.adapterHost.httpAdapter.reply(
      response,
      { statusCode: HttpStatus.NOT_FOUND, error: 'Not Found', message: error.message },
      HttpStatus.NOT_FOUND,
    );
  }
}
