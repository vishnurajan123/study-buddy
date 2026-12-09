import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.ts';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  // Every route lives under /api (e.g. GET /api/health), matching the SRS.
  app.setGlobalPrefix('api');
  // Let the Next.js dev server (a different origin) call this API from the browser.
  app.enableCors({ origin: config.get<string>('WEB_ORIGIN', 'http://localhost:3000') });

  const port = Number(config.get('PORT', 3001));
  await app.listen(port);
  console.log(`API listening on http://localhost:${port}/api`);
}
await bootstrap();
