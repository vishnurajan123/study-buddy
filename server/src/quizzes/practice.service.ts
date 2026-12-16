import { Injectable, Logger } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, count, desc, eq } from 'drizzle-orm';
import type { Difficulty } from 'core';
import { Clock } from '../common/clock.ts';
import type { Database } from '../db/db.module.ts';
import { answers, chunks, documents, questions, quizzes, topics } from '../db/schema.ts';
import { isWeak } from '../review/mastery.ts';
import { easier, pickPracticeExcerpts, PRACTICE_QUESTION_COUNT } from './generation.ts';
import { QuizzesService } from './quizzes.service.ts';

// At most one practice quiz per topic in this many hours: each costs about 3,000 model tokens.
export const PRACTICE_EVERY_HOURS = 24;
// No user is waiting on a worker (no 30 s proxy limit), so the model gets longer than in a request.
const PRACTICE_TIMEOUT_MS = 45_000;

export type PracticeOutcome = 'made' | 'gone' | 'not weak' | 'one waiting' | 'made recently' | 'no text';

// FR-21: "the system generates 5 new questions from that topic's unused chunks at one difficulty
// level lower". Run by the practice worker for a topic that an answer left weak.
@Injectable()
export class PracticeService {
  private readonly logger = new Logger(PracticeService.name);

  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly quizzes: QuizzesService,
    private readonly clock: Clock,
  ) {}

  async make(topicId: string): Promise<PracticeOutcome> {
    const [topic] = await this.db
      .select({
        id: topics.id,
        name: topics.name,
        summary: topics.summary,
        mastery: topics.mastery,
        answerCount: topics.answerCount,
        documentTitle: documents.title,
        userId: documents.userId,
      })
      .from(topics)
      .innerJoin(documents, eq(documents.id, topics.documentId))
      .where(eq(topics.id, topicId));
    if (!topic) return 'gone'; // the document was deleted meanwhile
    // Checked again here: answers given while the job waited may have lifted the topic.
    if (!isWeak(topic.mastery, topic.answerCount)) return 'not weak';

    // This topic's practice quizzes, with how many of their questions are answered.
    const earlier = await this.db
      .select({ createdAt: quizzes.createdAt, total: count(questions.id), answered: count(answers.id) })
      .from(quizzes)
      .innerJoin(questions, eq(questions.quizId, quizzes.id))
      .leftJoin(answers, eq(answers.questionId, questions.id))
      .where(and(eq(quizzes.kind, 'practice'), eq(questions.topicId, topicId)))
      .groupBy(quizzes.id);
    // One still waiting to be taken: another would only pile up.
    if (earlier.some((q) => q.answered < q.total)) return 'one waiting';
    const since = this.clock.now().getTime() - PRACTICE_EVERY_HOURS * 60 * 60 * 1000;
    if (earlier.some((q) => q.createdAt.getTime() > since)) return 'made recently';

    // The excerpts, with how many questions already used each one: unused first.
    const excerpts = await this.db
      .select({
        id: chunks.id,
        text: chunks.text,
        position: chunks.position,
        pageStart: chunks.pageStart,
        pageEnd: chunks.pageEnd,
        pageBreaks: chunks.pageBreaks,
        useCount: count(questions.id),
      })
      .from(chunks)
      .leftJoin(questions, eq(questions.chunkId, chunks.id))
      .where(eq(chunks.topicId, topicId))
      .groupBy(chunks.id)
      .orderBy(asc(chunks.position));
    const picked = pickPracticeExcerpts(excerpts).map((e) => ({ ...e, topicId }));
    if (picked.length === 0) return 'no text'; // a topic with only the student's own cards

    const difficulty = easier(await this.lastDifficulty(topicId));
    await this.quizzes.makeQuiz({
      userId: topic.userId,
      kind: 'practice',
      chosen: [{ id: topic.id, name: topic.name, summary: topic.summary, documentTitle: topic.documentTitle }],
      picked,
      excerptCount: excerpts.length,
      max: PRACTICE_QUESTION_COUNT,
      difficulty,
      timeoutMs: PRACTICE_TIMEOUT_MS,
    });
    this.logger.log(`Practice quiz for weak topic "${topic.name}" (mastery ${topic.mastery}), ${difficulty} questions`);
    return 'made';
  }

  // "One level lower" than what the student has been answering: the difficulty of the topic's most
  // recently answered question. None yet (weak from card reviews alone): medium, so easy is asked.
  private async lastDifficulty(topicId: string): Promise<Difficulty> {
    const [last] = await this.db
      .select({ difficulty: questions.difficulty })
      .from(answers)
      .innerJoin(questions, eq(questions.id, answers.questionId))
      .where(eq(questions.topicId, topicId))
      .orderBy(desc(answers.answeredAt))
      .limit(1);
    return last?.difficulty ?? 'medium';
  }
}
