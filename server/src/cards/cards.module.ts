import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { CardGenerationProcessor } from './card-generation.processor.ts';
import { CardGenerationService } from './card-generation.service.ts';
import { CardsController, TopicCardsController } from './cards.controller.ts';
import { CARDS_JOB_OPTIONS, CARDS_QUEUE } from './cards.queue.ts';
import { CardsRecovery } from './cards.recovery.ts';
import { CardsService } from './cards.service.ts';

// Flashcards (FR-15, FR-16): the API, the "cards" queue and its worker. AiService comes from the
// global LlmModule, the database from the global DbModule.
@Module({
  imports: [BullModule.registerQueue({ name: CARDS_QUEUE, defaultJobOptions: CARDS_JOB_OPTIONS })],
  controllers: [CardsController, TopicCardsController],
  providers: [CardsService, CardGenerationService, CardGenerationProcessor, CardsRecovery],
})
export class CardsModule {}
