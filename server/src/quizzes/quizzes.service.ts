import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { AiOutputError, AiService } from '@nestjs/ai';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { quizGenerationSchema, type AnswerResult, type Difficulty, type QuizDto, type QuizGeneration, type QuizKind, type QuizSummaryDto, type SubmitAnswerInput } from 'core';
import { Clock } from '../common/clock.ts';
import type { Database } from '../db/db.module.ts';
import { answers, chunks, documents, questions, quizzes, topics, type Answer, type Question } from '../db/schema.ts';
import { GENERATE_MAX_OUTPUT_TOKENS } from '../llm/llm.models.ts';
import { recordAnswer } from '../review/topic-mastery.ts';
import { cleanQuestions, pickQuizExcerpts, questionCount, quizInstructions, quizPrompt, type ExcerptForQuiz, type QuizTopic } from './generation.ts';
import { PracticeQueue } from './practice.queue.ts';

// Next's proxy (client/src/proxy.ts) gives up on a forwarded request after 30 s. A quiz is made
// inside the request, so both tries together must finish well before that: after 25 s the call is
// cancelled and the student gets a clear 503 instead of a dropped connection.
export const QUIZ_TIMEOUT_MS = 25_000;
const NOT_NOW = 'Could not make a quiz right now. Try again in a minute.';

// Quizzes (FR-17, FR-18): make one for chosen topics, show it, grade answers one at a time.
//
// Made in the request, not in a queue like cards: the student is waiting on the screen for this
// quiz, and one model call takes 1 to 5 s on Groq. There is no status to keep: the quiz either
// exists with its questions, or the request failed and nothing was saved.
//
// Ownership (NFR-9): a quiz has user_id; the topics it is made from are checked through their
// documents. Another user's quiz or topic is a 404.
@Injectable()
export class QuizzesService {
  private readonly logger = new Logger(QuizzesService.name);

  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly ai: AiService,
    private readonly clock: Clock,
    private readonly practice: PracticeQueue,
  ) {}

  // FR-17: the chosen topics' excerpts -> one model call (model 'generate': Groq first) -> every
  // question checked (generation.ts) -> the quiz and its good questions saved together.
  async create(userId: string, topicIds: string[]): Promise<QuizDto> {
    const owned = await this.db
      .select({ id: topics.id, name: topics.name, summary: topics.summary, documentTitle: documents.title })
      .from(topics)
      .innerJoin(documents, eq(documents.id, topics.documentId))
      .where(and(inArray(topics.id, topicIds), eq(documents.userId, userId)));
    if (owned.length !== topicIds.length) throw new NotFoundException('Topic not found');
    const chosen = topicIds.map((id) => owned.find((t) => t.id === id)!); // in the student's order

    const excerpts = await this.db
      .select({ id: chunks.id, topicId: chunks.topicId, text: chunks.text, pageStart: chunks.pageStart, pageEnd: chunks.pageEnd, pageBreaks: chunks.pageBreaks })
      .from(chunks)
      .where(inArray(chunks.topicId, topicIds))
      .orderBy(asc(chunks.position));
    const picked = pickQuizExcerpts(
      chosen,
      excerpts.map((e) => ({ ...e, topicId: e.topicId! })), // not null: filtered by topic above
    );
    if (picked.length === 0) throw new ConflictException('These topics have no text to make questions from.');

    const quizId = await this.makeQuiz({
      userId,
      kind: 'chosen',
      chosen,
      picked,
      excerptCount: excerpts.length,
      max: questionCount(picked.length),
      timeoutMs: QUIZ_TIMEOUT_MS,
    });
    return this.get(userId, quizId);
  }

  // One model call -> every question checked (generation.ts) -> the quiz and its good questions
  // saved together. Shared by the student's quizzes (above) and the practice quizzes for weak topics
  // (practice.service.ts, Phase 6). Throws 503 when no usable question came back; nothing is saved.
  async makeQuiz(input: {
    userId: string;
    kind: QuizKind;
    chosen: QuizTopic[];
    picked: ExcerptForQuiz[];
    excerptCount: number; // how many the topics have, for the log
    max: number;
    difficulty?: Difficulty; // all questions at this level (practice); left out = a mix
    timeoutMs: number;
  }): Promise<string> {
    const { userId, kind, chosen, picked, max } = input;
    const started = Date.now();
    const answer = await this.ask(quizInstructions(max, input.difficulty), quizPrompt(chosen, picked), input.timeoutMs);
    const { questions: made, dropped, corrected, unquoted } = cleanQuestions(answer, picked, max);
    this.logger.log(
      `${kind === 'practice' ? 'Practice quiz' : 'Quiz'} on ${chosen.length} topic(s): ${made.length} kept of ${answer.questions.length} from ${picked.length}/${input.excerptCount} excerpts ` +
        `in ${Date.now() - started} ms; ${corrected} page(s) corrected from the quote${Object.keys(dropped).length ? `; dropped ${JSON.stringify(dropped)}` : ''}`,
    );
    if (unquoted.length) this.logger.warn(`Quotes not found in their excerpt: ${JSON.stringify(unquoted)}`);
    if (made.length === 0) throw new ServiceUnavailableException(NOT_NOW);

    const topicIds = chosen.map((t) => t.id);
    return this.db.transaction(async (tx) => {
      // FOR SHARE on the topics: a document being deleted right now waits until this commits (and
      // then removes these questions with it), and one deleted while the model was answering is
      // noticed here instead of failing on the foreign key.
      const still = await tx.select({ id: topics.id }).from(topics).where(inArray(topics.id, topicIds)).for('share');
      if (still.length !== topicIds.length) throw new NotFoundException('Topic not found');
      const [quiz] = await tx.insert(quizzes).values({ userId, kind, createdAt: this.clock.now() }).returning({ id: quizzes.id });
      await tx.insert(questions).values(made.map((q, position) => ({ ...q, quizId: quiz!.id, position })));
      return quiz!.id;
    });
  }

  // The quiz with its questions; answered ones carry their result. Unanswered ones have no right
  // answer in them at all (core quizQuestionSchema).
  async get(userId: string, quizId: string): Promise<QuizDto> {
    const [quiz] = await this.db.select().from(quizzes).where(and(eq(quizzes.id, quizId), eq(quizzes.userId, userId)));
    if (!quiz) throw new NotFoundException('Quiz not found');
    const rows = await this.db
      .select({ question: questions, answer: answers })
      .from(questions)
      .leftJoin(answers, eq(answers.questionId, questions.id))
      .where(eq(questions.quizId, quizId))
      .orderBy(asc(questions.position));
    const topicRows = rows.length
      ? await this.db
          .select({ id: topics.id, name: topics.name, documentTitle: documents.title })
          .from(topics)
          .innerJoin(documents, eq(documents.id, topics.documentId))
          .where(inArray(topics.id, [...new Set(rows.map((r) => r.question.topicId))]))
      : [];
    const firstSeen = (id: string) => rows.findIndex((r) => r.question.topicId === id);
    return {
      id: quiz.id,
      kind: quiz.kind,
      createdAt: quiz.createdAt.toISOString(),
      topics: topicRows.sort((a, b) => firstSeen(a.id) - firstSeen(b.id)),
      questions: rows.map(({ question, answer }) => ({
        id: question.id,
        position: question.position,
        type: question.type,
        prompt: question.prompt,
        options: question.options,
        difficulty: question.difficulty,
        topicId: question.topicId,
        answer: answer ? toAnswerResult(question, answer) : null,
      })),
    };
  }

  // The 20 newest quizzes with their progress, counted from the answers (nothing stored twice).
  // Quizzes left without questions (their documents were deleted) are not listed.
  async list(userId: string): Promise<QuizSummaryDto[]> {
    const rows = await this.db
      .select({
        id: quizzes.id,
        kind: quizzes.kind,
        createdAt: quizzes.createdAt,
        questionCount: count(questions.id),
        answeredCount: count(answers.id),
        // FILTER: count only the rows that match; Drizzle has no helper for it, so plain SQL.
        correctCount: sql<number>`count(*) filter (where ${answers.isCorrect})`.mapWith(Number),
      })
      .from(quizzes)
      .innerJoin(questions, eq(questions.quizId, quizzes.id))
      .leftJoin(answers, eq(answers.questionId, questions.id))
      .where(eq(quizzes.userId, userId))
      .groupBy(quizzes.id)
      .orderBy(desc(quizzes.createdAt))
      .limit(20);
    if (rows.length === 0) return [];
    const names = await this.db
      .selectDistinct({ quizId: questions.quizId, name: topics.name })
      .from(questions)
      .innerJoin(topics, eq(topics.id, questions.topicId))
      .where(inArray(questions.quizId, rows.map((r) => r.id)));
    return rows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      topicNames: names.filter((n) => n.quizId === r.id).map((n) => n.name),
    }));
  }

  // FR-18: save the answer, then reveal right or wrong, the right option, why, and the page.
  async answer(userId: string, quizId: string, input: SubmitAnswerInput): Promise<AnswerResult> {
    const [row] = await this.db
      .select({ question: questions })
      .from(questions)
      .innerJoin(quizzes, eq(quizzes.id, questions.quizId))
      .where(and(eq(questions.id, input.questionId), eq(questions.quizId, quizId), eq(quizzes.userId, userId)));
    if (!row) throw new NotFoundException('Question not found');
    const { question } = row;
    if (input.chosenIndex >= question.options.length) throw new BadRequestException('There is no such option.');

    // answers.question_id is unique: a second answer (another tab, a double click) inserts nothing.
    // Phase 6: the answer also moves its topic's mastery (FR-20), in the same transaction.
    const saved = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(answers)
        .values({
          questionId: question.id,
          userId,
          chosenIndex: input.chosenIndex,
          isCorrect: input.chosenIndex === question.correctIndex,
          answeredAt: this.clock.now(), // the Clock, so streaks and "today" can be tested
        })
        .onConflictDoNothing({ target: answers.questionId })
        .returning();
      const mastery = row ? await recordAnswer(tx, question.topicId, row.isCorrect) : null;
      return row ? { row, mastery: mastery! } : null;
    });
    if (!saved) throw new ConflictException('This question has already been answered.');
    // After the commit, not inside it: the worker must find the answer saved (FR-21).
    if (saved.mastery.weak) await this.practice.request(question.topicId);
    return toAnswerResult(question, saved.row);
  }

  private async ask(instructions: string, prompt: string, timeoutMs: number): Promise<QuizGeneration> {
    const deadline = AbortSignal.timeout(timeoutMs); // one deadline for both tries
    // SRS 8.3 / NFR-7: an answer that does not fit the schema is asked for once more, then the
    // request fails with 503 (logged). Nothing is saved.
    for (let attempt = 1; ; attempt++) {
      try {
        const result = await this.ai.generateObject({
          model: 'generate',
          schema: quizGenerationSchema,
          schemaName: 'quiz',
          instructions,
          prompt,
          temperature: 0.4,
          maxOutputTokens: GENERATE_MAX_OUTPUT_TOKENS,
          abortSignal: deadline,
          label: 'quiz',
        });
        this.logger.log(
          `Quiz from ${result.model.provider}/${result.model.modelId} ` +
            `(${result.usage.inputTokens ?? '?'} tokens in, ${result.usage.outputTokens ?? '?'} out)`,
        );
        return result.object;
      } catch (err) {
        if (err instanceof AiOutputError && attempt < 2 && !deadline.aborted) {
          this.logger.warn('Quiz: answer did not match the schema, asking again');
          continue;
        }
        this.logger.error(`Quiz could not be made: ${err instanceof Error ? err.message : String(err)}`);
        throw new ServiceUnavailableException(NOT_NOW);
      }
    }
  }
}

function toAnswerResult(question: Question, answer: Answer): AnswerResult {
  return {
    chosenIndex: answer.chosenIndex,
    isCorrect: answer.isCorrect,
    correctIndex: question.correctIndex,
    explanation: question.explanation,
    sourcePage: question.sourcePage,
    chunkId: question.chunkId,
  };
}
