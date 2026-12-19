import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.ts';
import { configureApp } from './app.setup.ts';

async function bootstrap() {
  // LOG_FORMAT=json (set in the Docker image): one JSON object per log line, with level, time,
  // context and message as fields. A hosting dashboard can then filter by level or search a
  // field, which coloured text lines do not allow. Locally the default stays readable text.
  const logger = new ConsoleLogger({ json: process.env.LOG_FORMAT === 'json' });
  const app = await NestFactory.create(AppModule, { logger });
  configureApp(app);

  const port = Number(app.get(ConfigService).get('PORT', 3001));
  await app.listen(port);
  new Logger('Bootstrap').log(`API listening on port ${port} (/api)`);
}
await bootstrap();
