import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PASTE_MAX_CHARS } from 'core';

// App-wide settings, shared by main.ts and the e2e tests so tests run the same app as production.
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);

  // Validates every @Body({ schema }), @Query({ schema }) ... against its Zod schema; 400 if it does not match.
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  // JSON bodies are limited to 100 KB by default; pasted notes may be up to PASTE_MAX_CHARS
  // characters (up to 4 bytes each in UTF-8). File uploads are multipart and not affected.
  (app as NestExpressApplication).useBodyParser('json', { limit: PASTE_MAX_CHARS * 4 + 10_000 });
  // Every route lives under /api (e.g. GET /api/health), matching the SRS.
  app.setGlobalPrefix('api');
  // Let the Next.js dev server (a different origin) call this API from the browser.
  app.enableCors({ origin: config.get<string>('WEB_ORIGIN', 'http://localhost:3000') });
}
