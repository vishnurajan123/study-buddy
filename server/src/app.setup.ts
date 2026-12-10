import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// App-wide settings, shared by main.ts and the e2e tests so tests run the same app as production.
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);

  // Validates every @Body({ schema }), @Query({ schema }) ... against its Zod schema; 400 if it does not match.
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  // Every route lives under /api (e.g. GET /api/health), matching the SRS.
  app.setGlobalPrefix('api');
  // Let the Next.js dev server (a different origin) call this API from the browser.
  app.enableCors({ origin: config.get<string>('WEB_ORIGIN', 'http://localhost:3000') });
}
