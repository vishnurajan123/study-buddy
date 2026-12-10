import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

// Every error response from the API has this one shape, so the client can always read `message`.
export interface ErrorBody {
  statusCode: number;
  error: string; // reason phrase: 'Bad Request', 'Unauthorized', ...
  message: string | string[]; // an array for validation errors (one entry per bad field)
  errorCode?: string; // machine-readable code from @nestjs/authentication, e.g. 'missing_credentials'
}

// @Catch() with no arguments: catches everything thrown in any controller, service, guard or pipe.
// Registered globally in app.module.ts (APP_FILTER).
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const body = this.toBody(exception);
    res.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown): ErrorBody {
    // Errors we threw on purpose: NotFoundException, UnauthorizedException, validation 400s, ...
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const response = exception.getResponse();
      const raw = typeof response === 'string' ? { message: response } : (response as Record<string, unknown>);
      return {
        statusCode,
        error: reasonPhrase(statusCode),
        message: (raw.message as string | string[] | undefined) ?? reasonPhrase(statusCode),
        ...(typeof raw.errorCode === 'string' && { errorCode: raw.errorCode }),
      };
    }

    // Postgres unique violation (e.g. two sign-ups with the same email at the same moment).
    if (pgErrorCode(exception) === '23505') {
      return { statusCode: 409, error: reasonPhrase(409), message: 'Already exists' };
    }

    // Anything else is a bug: log the details for us, show nothing internal to the client.
    this.logger.error(exception instanceof Error ? (exception.stack ?? exception.message) : String(exception));
    return { statusCode: 500, error: reasonPhrase(500), message: 'Internal server error' };
  }
}

// 404 -> 'Not Found', 409 -> 'Conflict', using Nest's HttpStatus enum names.
function reasonPhrase(status: number): string {
  const name = HttpStatus[status];
  if (!name) return 'Error';
  return name
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

// Drizzle wraps driver errors (DrizzleQueryError), so the Postgres code can be on the error or its cause.
function pgErrorCode(err: unknown): string | undefined {
  for (let e: unknown = err, i = 0; e && i < 3; e = (e as { cause?: unknown }).cause, i++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return code;
  }
  return undefined;
}
