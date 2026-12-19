import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LocalDisk, StorageModule } from '@nestjs/storage';
import { resolve } from 'node:path';
import { AppController } from './app.controller.ts';
import { AppService } from './app.service.ts';
import { envSchema } from './config/env.ts';
import { AuthModule } from './auth/auth.module.ts';
import { AllExceptionsFilter } from './common/all-exceptions.filter.ts';
import { DbModule } from './db/db.module.ts';
import { CardsModule } from './cards/cards.module.ts';
import { DashboardModule } from './dashboard/dashboard.module.ts';
import { ClockModule } from './common/clock.ts';
import { QuizzesModule } from './quizzes/quizzes.module.ts';
import { DocumentsModule } from './documents/documents.module.ts';
import { QueueModule } from './queue/queue.module.ts';
import { LlmModule } from './llm/llm.module.ts';
import { RagModule } from './rag/rag.module.ts';
import { ReviewModule } from './review/review.module.ts';
import { UsersModule } from './users/users.module.ts';

// The root module: Nest starts here and builds everything these imports need.
@Module({
  imports: [
    // Loads server/.env into process.env and the injectable ConfigService.
    // validationSchema: every env variable checked at start-up (src/config/env.ts); a bad one stops the app.
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    DbModule, // database connection (global)
    ClockModule, // the current time, replaceable in tests (global)
    UsersModule,
    AuthModule, // also installs the global auth guard
    // File storage (global): uploaded documents live on the local disk under STORAGE_DIR
    // (default server/storage), outside anything a web server serves (NFR-10).
    // Deployed, this becomes an S3Disk; the code that reads and writes files stays the same.
    StorageModule.forRootAsync({
      isGlobal: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        default: 'documents',
        disks: { documents: new LocalDisk({ root: resolve(config.get('STORAGE_DIR', 'storage'), 'documents') }) },
      }),
    }),
    QueueModule, // BullMQ's Redis connection, used by the ingestion queue
    LlmModule, // language models (Gemini, then Groq / OpenRouter), global AiService
    DocumentsModule, // also brings in IngestionModule (the queue and its worker)
    RagModule, // search over the user's chunks, the source text of citations (Phase 4)
    CardsModule, // flashcards: the API, the "cards" queue and its worker (Phase 5)
    QuizzesModule, // quizzes: made in the request, graded one answer at a time (Phase 5)
    ReviewModule, // spaced review: today's queue, grades, mastery (Phase 6)
    DashboardModule, // the Today page: review counts, streak, activity, mastery (Phase 6)
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // APP_FILTER: use this exception filter for every route in the app.
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
