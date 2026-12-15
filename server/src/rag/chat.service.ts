import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { AiService, type AiTextResult } from '@nestjs/ai';
import { InjectDrizzle } from '@nestjs/drizzle';
import type { UIMessageChunk } from 'ai';
import { eq, inArray, sql } from 'drizzle-orm';
import { CHAT_QUESTION_MAX_CHARS, NOT_IN_NOTES_ANSWER, parseCitations, type ChatRequest, type ChatSource, type NotInNotes } from 'core';
import type { Database } from '../db/db.module.ts';
import { chunks, documents, topics } from '../db/schema.ts';
import { CHAT_INSTRUCTIONS, CONTEXT_CHUNKS, chatPrompt, isReferenceTopic, lastQuestion, unsupportedPages } from './prompt.ts';
import { cleanRewrite, fallbackQuery, isFollowUp, REWRITE_INSTRUCTIONS, rewritePrompt } from './rewrite.ts';
import { SearchService, type SearchHit } from './search.service.ts';

// The "not in your notes" gate (FR-11): if the reranker gives even the best excerpt a score below
// this, the notes do not cover the question, and the language model is not called at all.
// Tuned on the eval set (2026-12-11, mxbai-rerank-xsmall-v1): the best excerpt scored 0.048 to 0.97
// for answerable questions and 0.006 to 0.020 for unrelated ones (chocolate cake, football).
// It does NOT catch near misses: "Who discovered ATP?" when the notes explain ATP but not its
// history scores 0.08 to 0.78, as high as real answers. For those, the prompt tells the model to
// reply NOT_IN_NOTES_ANSWER. The gate saves a model call (and quota) for the obvious cases.
// The score is not absolute either: "Who won the 2018 FIFA World Cup?" scored 0.128 against a
// 3-sentence note about plants. A threshold high enough to stop that would refuse real answers
// (the lowest answerable question scored 0.048), so such questions are left to the model too.
export const NOT_IN_NOTES_SCORE = 0.03;

// The longest a follow-up rewrite may take, fallbacks included. Groq rewrites in well under a
// second; a slow fallback provider would hold the answer back for tens of seconds (NFR-4).
const REWRITE_TIMEOUT_MS = 4_000;

// What the browser receives is the AI SDK's "UI message stream": one JSON chunk per event
// (start, text-delta, ..., finish), as server-sent events. useChat() turns it into a message.
type Chunk = UIMessageChunk;

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly search: SearchService,
    private readonly ai: AiService,
    @InjectDrizzle() private readonly db: Database,
  ) {}

  // Retrieve, then generate: returns the answer as a stream, once its first word has arrived.
  async answer(userId: string, request: ChatRequest): Promise<ReadableStream<Chunk>> {
    const question = lastQuestion(request.messages);
    if (!question) throw new BadRequestException('The last message must be a question.');
    if (question.length > CHAT_QUESTION_MAX_CHARS) {
      throw new BadRequestException(`A question can be up to ${CHAT_QUESTION_MAX_CHARS} characters.`);
    }
    const started = performance.now();

    // 1. A follow-up ("where does it happen?") becomes a question that stands on its own.
    const standalone = await this.standaloneQuestion(request.messages, question);

    // 2. Retrieve: vector + keyword search, merged, reranked (SearchService).
    const hits = await this.search.search(userId, standalone, { documentId: request.documentId });
    const best = hits[0];
    if (!best || best.score < NOT_IN_NOTES_SCORE) {
      this.logger.log(`Not in the notes (best score ${best?.score.toFixed(3) ?? 'none'}): no model call`);
      return streamOf([{ type: 'start' }, { type: 'data-not-in-notes', data: await this.notInNotes(hits) }, { type: 'finish' }]);
    }
    const sources = hits.slice(0, CONTEXT_CHUNKS);

    // 3. Generate: the model answers from the excerpts only, streamed word by word. Model `chat`
    // is Groq first, then the other providers (src/llm/llm.models.ts).
    const answer = this.ai.streamText({
      model: 'chat',
      instructions: CHAT_INSTRUCTIONS,
      prompt: chatPrompt(standalone, sources, request.explainLikeNew ?? false),
      temperature: 0.2, // low: stick to the excerpts' wording rather than being creative
      label: 'chat',
    });

    // Wait for the first chunk before answering the HTTP request. @nestjs/ai sends nothing until
    // the model has produced content, so a provider that fails first (quota, timeout) is retried
    // or replaced by the next one in the meantime. If all of them fail we still have not sent a
    // byte: the request can end with a normal error response (503) instead of a broken stream.
    const reader = answer.toUIMessageStream().getReader();
    const first = await reader.read();
    if (first.done || first.value.type === 'error') {
      const reason = await answer.result.then(
        () => 'empty answer',
        (err: unknown) => String(err),
      );
      this.logger.error(`No answer: ${reason}`);
      throw new ServiceUnavailableException('Answering is not available right now. Try again in a minute.');
    }

    // The first chunk is always `start` (the message begins). Right after it, the sources the
    // answer is written from, so the page can turn [p.N] tags into links as soon as they appear.
    const sourcesChunk: Chunk = { type: 'data-sources', data: sources.map(toChatSource) };
    let firstWordMs: number | undefined;
    return new ReadableStream<Chunk>({
      start: (controller) => {
        controller.enqueue(first.value);
        controller.enqueue(sourcesChunk);
      },
      pull: async (controller) => {
        // Skip what the browser has no use for: reasoning models (gpt-oss) stream their thinking
        // as reasoning-* chunks before the answer. It is not the answer, and not grounded.
        let next = await reader.read();
        while (!next.done && next.value.type.startsWith('reasoning-')) next = await reader.read();
        if (next.done) {
          controller.close();
          void answer.result.then(
            (result) => this.logAnswer(result, sources, firstWordMs, performance.now() - started),
            (err: unknown) => this.logger.warn(`Answer broke off: ${String(err)}`),
          );
          return;
        }
        if (next.value.type === 'text-delta') firstWordMs ??= performance.now() - started; // NFR-4: within 3 s
        controller.enqueue(next.value);
      },
      // The browser went away (tab closed, Stop pressed): stop the model call too.
      cancel: (reason) => reader.cancel(reason),
    });
  }

  // FR-14: the question to search for and answer. The first question as it is; a follow-up
  // rewritten by the model with the conversation so far. Never fails: if the model does not answer
  // in time, the previous question and this one together are a usable search query.
  private async standaloneQuestion(messages: ChatRequest['messages'], question: string): Promise<string> {
    if (!isFollowUp(messages)) return question;
    const started = performance.now();
    try {
      const { text } = await this.ai.generateText({
        model: 'chat',
        instructions: REWRITE_INSTRUCTIONS,
        prompt: rewritePrompt(messages),
        temperature: 0,
        maxOutputTokens: 300, // a question; gpt-oss's short reasoning counts too
        abortSignal: AbortSignal.timeout(REWRITE_TIMEOUT_MS),
        label: 'rewrite',
      });
      const rewritten = cleanRewrite(text);
      if (rewritten) {
        this.logger.log(`Follow-up rewritten in ${Math.round(performance.now() - started)} ms: "${question}" -> "${rewritten}"`);
        return rewritten;
      }
      this.logger.warn(`Unusable rewrite: "${text.slice(0, 200)}"`);
    } catch (err) {
      this.logger.warn(`Rewrite failed after ${Math.round(performance.now() - started)} ms: ${String(err)}`);
    }
    return fallbackQuery(messages);
  }

  // NFR-3: every page the answer cites must be one of the retrieved excerpts' pages.
  private logAnswer(result: AiTextResult, sources: SearchHit[], firstWordMs: number | undefined, totalMs: number) {
    const model = result.steps.at(-1)?.model;
    const cited = [...new Set(parseCitations(result.text).flatMap((c) => c.pages))];
    const unsupported = unsupportedPages(cited, sources);
    this.logger.log(
      `Answer from ${model?.provider}/${model?.modelId}: first word ${firstWordMs === undefined ? '-' : Math.round(firstWordMs)} ms, done ${Math.round(totalMs)} ms, ` +
        `${result.usage.inputTokens} tokens in, ${result.usage.outputTokens} out, cites ${cited.length ? cited.map((p) => `p.${p}`).join(' ') : 'nothing'}`,
    );
    if (cited.length === 0 && result.text.trim() !== NOT_IN_NOTES_ANSWER) {
      this.logger.warn('Answer cites no page');
    }
    if (unsupported.length) {
      this.logger.warn(`Answer cites pages that were not retrieved: ${unsupported.map((p) => `p.${p}`).join(' ')}`);
    }
  }

  // What the notes do cover, to suggest instead: the topics of the closest excerpts, up to 3.
  private async notInNotes(hits: SearchHit[]): Promise<NotInNotes> {
    if (hits.length === 0) return { reason: 'no-documents', topics: [] };
    const topicIds = [...new Set(hits.flatMap((h) => (h.topicId ? [h.topicId] : [])))];
    if (topicIds.length === 0) return { reason: 'no-match', topics: [] };
    const rows = await this.db
      .select({
        id: topics.id,
        name: topics.name,
        documentTitle: documents.title,
        pageStart: sql<number>`min(${chunks.pageStart})::int`,
        pageEnd: sql<number>`max(${chunks.pageEnd})::int`,
      })
      .from(topics)
      .innerJoin(documents, eq(documents.id, topics.documentId))
      .innerJoin(chunks, eq(chunks.topicId, topics.id))
      .where(inArray(topics.id, topicIds))
      .groupBy(topics.id, documents.title);
    // In the order of the excerpts (closest first), not the database's order.
    // Reference lists are often the "closest" text to an unrelated question; never suggest them.
    const ordered = topicIds.flatMap((id) => rows.filter((r) => r.id === id && !isReferenceTopic(r.name))).slice(0, 3);
    return {
      reason: 'no-match',
      topics: ordered.map((t) => ({ name: t.name, documentTitle: t.documentTitle, pageStart: t.pageStart, pageEnd: t.pageEnd })),
    };
  }
}

function toChatSource(hit: SearchHit): ChatSource {
  return { id: hit.id, documentId: hit.documentId, documentTitle: hit.documentTitle, pageStart: hit.pageStart, pageEnd: hit.pageEnd, text: hit.text };
}

function streamOf(chunks: Chunk[]): ReadableStream<Chunk> {
  return new ReadableStream({
    start: (controller) => {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}
