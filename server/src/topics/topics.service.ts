import { Injectable, Logger } from '@nestjs/common';
import { AiOutputError, AiService } from '@nestjs/ai';
import { topicGroupingSchema, type TopicGrouping } from 'core';
import { EmbeddingService } from '../embeddings/embedding.service.ts';
import {
  assignChunks,
  cleanGrouping,
  finalizeTopics,
  topicInstructions,
  topicPrompt,
  type ChunkForTopics,
  type TopicResult,
} from './grouping.ts';

// Groups a document's chunks into named topics (FR-8, SRS 8.1 step 4):
// 1. One call to the language model with a short preview of every chunk (or of an evenly spaced
//    sample, for long documents: grouping.ts). generateObject() sends
//    the Zod schema as JSON Schema, so the model answers JSON in that shape, and checks the answer.
// 2. Clean the answer (grouping.ts).
// 3. Embed each topic's name + summary and give every chunk its closest topic.
//
// Which model answers is configured in LlmModule: Gemini, then Groq and OpenRouter if Gemini fails.
@Injectable()
export class TopicsService {
  private readonly logger = new Logger(TopicsService.name);

  constructor(
    private readonly ai: AiService,
    private readonly embeddings: EmbeddingService,
  ) {}

  async group(title: string, chunks: ChunkForTopics[], chunkVectors: number[][]): Promise<TopicResult> {
    const { prompt, shown } = topicPrompt(title, chunks);
    const answer = await this.ask(title, prompt, chunks.length);
    const topics = cleanGrouping(answer, shown, chunks.length);
    if (topics.length === 0) throw new Error('The model answered no usable topics');

    const topicVectors = await this.embeddings.embed(topics.map((t) => `${t.name}. ${t.summary}`));
    return finalizeTopics(topics, assignChunks(chunkVectors, topicVectors, topics.map((t) => t.claims)));
  }

  private async ask(title: string, prompt: string, chunkCount: number): Promise<TopicGrouping> {
    // SRS 8.3: an answer that is not valid JSON for the schema is asked for once more.
    // (Network errors and 429s are retried by @nestjs/ai itself, then passed to the fallback model.)
    for (let attempt = 1; ; attempt++) {
      try {
        const result = await this.ai.generateObject({
          schema: topicGroupingSchema,
          schemaName: 'topics',
          instructions: topicInstructions(chunkCount),
          prompt,
          temperature: 0.2, // low: the same notes should give much the same topics
          label: 'topics', // names the call in usage events
        });
        this.logger.log(
          `Topics for "${title}": ${result.object.topics.length} from ${result.model.provider}/${result.model.modelId} ` +
            `(${result.usage.inputTokens ?? '?'} tokens in, ${result.usage.outputTokens ?? '?'} out)`,
        );
        return result.object;
      } catch (err) {
        if (err instanceof AiOutputError && attempt < 2) {
          this.logger.warn(`Topics for "${title}": answer did not match the schema, asking again`);
          continue;
        }
        throw err;
      }
    }
  }
}
