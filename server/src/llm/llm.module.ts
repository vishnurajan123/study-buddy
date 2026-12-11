import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiModule } from '@nestjs/ai';
import { buildModels } from './llm.models.ts';

// Language models for the whole app (SRS "LlmModule"), through @nestjs/ai. Global: any service
// can inject AiService and call generateText / generateObject without importing anything.
@Module({
  imports: [
    AiModule.forRootAsync({
      isGlobal: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        models: buildModels(config),
        defaults: {
          // SRS 8.4: retry little, so a used-up quota (429) moves on to the next provider quickly.
          retry: { attempts: 2 },
          // Per attempt. Free-tier Gemini took 5 to 70 s per call (2026-12-11). 2 attempts of at
          // most 45 s keep a stuck call inside the 2-minute target (NFR-5) before the fallback.
          timeout: '45s',
        },
      }),
    }),
  ],
})
export class LlmModule {}
