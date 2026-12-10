import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.ts';
import { configureApp } from './app.setup.ts';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);

  const port = Number(app.get(ConfigService).get('PORT', 3001));
  await app.listen(port);
  console.log(`API listening on http://localhost:${port}/api`);
}
await bootstrap();
