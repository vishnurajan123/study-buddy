import { Injectable, Logger } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { AiOutputError, AiService } from '@nestjs/ai';
import { asc, eq } from 'drizzle-orm';
import { cardGenerationSchema, type CardGeneration } from 'core';
import type { Database } from '../db/db.module.ts';
import { cards, chunks, documents, topics } from '../db/schema.ts';
import { GENERATE_MAX_OUTPUT_TOKENS } from '../llm/llm.models.ts';
import { cardCount, cardInstructions, cardPrompt, cleanCards, pickExcerpts } from './generation.ts';

// Makes one topic's flashcards (FR-15, SRS 8.3). Runs in the queue worker (card-generation.processor.ts):
//
//   the topic's excerpts -> one model call (model 'generate': Groq, then Gemini, then OpenRouter)
//   -> the answer checked against the schema (a wrong shape is asked for once more)
//   -> every card checked (generation.ts: excerpt, page, length, duplicates); bad cards dropped
//   -> the good ones saved, cards_status 'ready'
//
// One call per topic, not per card: the free tiers count requests (SRS 8.3).
@Injectable()
export class CardGenerationService {
  private readonly logger = new Logger(CardGenerationService.name);

  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly ai: AiService,
  ) {}

  async generate(topicId: string): Promise<void> {
    const [row] = await this.db
      .select({ topic: topics, documentTitle: documents.title })
      .from(topics)
      .innerJoin(documents, eq(documents.id, topics.documentId))
      .where(eq(topics.id, topicId));
    if (!row) {
      this.logger.log(`Topic ${topicId} was deleted before its cards were made; nothing to do`);
      return;
    }
    const excerpts = await this.db
      .select({ id: chunks.id, text: chunks.text, pageStart: chunks.pageStart, pageEnd: chunks.pageEnd, pageBreaks: chunks.pageBreaks })
      .from(chunks)
      .where(eq(chunks.topicId, topicId))
      .orderBy(asc(chunks.position));
    if (excerpts.length === 0) throw new Error('The topic has no excerpts');

    const picked = pickExcerpts(excerpts);
    const max = cardCount(picked.length);
    const started = Date.now();
    const answer = await this.ask(row.topic.name, cardInstructions(max), cardPrompt(row.topic, row.documentTitle, picked));
    const { cards: made, dropped, corrected, unquoted } = cleanCards(answer, picked, max);
    this.logger.log(
      `Cards for "${row.topic.name}": ${made.length} kept of ${answer.cards.length} from ${picked.length}/${excerpts.length} excerpts ` +
        `in ${Date.now() - started} ms; ${corrected} page(s) corrected from the quote${Object.keys(dropped).length ? `; dropped ${JSON.stringify(dropped)}` : ''}`,
    );
    if (unquoted.length) this.logger.warn(`Quotes not found in their excerpt: ${JSON.stringify(unquoted)}`);
    if (made.length === 0) throw new Error('The model answered no usable cards');

    await this.db.transaction(async (tx) => {
      // Lock the topic row: a document deleted meanwhile has taken its topic with it (nothing to
      // save), and one deleted now waits until we commit, then removes the cards with it.
      const [stillThere] = await tx.select({ id: topics.id }).from(topics).where(eq(topics.id, topicId)).for('update');
      if (!stillThere) return;
      await tx.insert(cards).values(made.map((c) => ({ ...c, topicId, createdBy: 'ai' as const })));
      await tx.update(topics).set({ cardsStatus: 'ready' }).where(eq(topics.id, topicId));
    });
  }

  async markFailed(topicId: string): Promise<void> {
    await this.db.update(topics).set({ cardsStatus: 'failed' }).where(eq(topics.id, topicId));
  }

  private async ask(topicName: string, instructions: string, prompt: string): Promise<CardGeneration> {
    // SRS 8.3 / NFR-7: an answer that does not fit the schema is asked for once more, then the job
    // fails (logged; the student sees "failed" and can try again).
    for (let attempt = 1; ; attempt++) {
      try {
        const result = await this.ai.generateObject({
          model: 'generate',
          schema: cardGenerationSchema,
          schemaName: 'flashcards',
          instructions,
          prompt,
          temperature: 0.3,
          maxOutputTokens: GENERATE_MAX_OUTPUT_TOKENS,
          label: 'cards',
        });
        this.logger.log(
          `Cards for "${topicName}" from ${result.model.provider}/${result.model.modelId} ` +
            `(${result.usage.inputTokens ?? '?'} tokens in, ${result.usage.outputTokens ?? '?'} out)`,
        );
        return result.object;
      } catch (err) {
        if (err instanceof AiOutputError && attempt < 2) {
          this.logger.warn(`Cards for "${topicName}": answer did not match the schema, asking again`);
          continue;
        }
        throw err;
      }
    }
  }
}
