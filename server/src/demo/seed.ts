// Creates the shared demo account (Phase 7 step 5): bun run demo:seed [--reset]
//
// Nothing to do without DEMO_EMAIL, or when the account already exists (--reset deletes it and
// starts again). The API image runs it before the API starts, so a fresh deploy has a demo.
//
// What a visitor finds:
// - two Wikipedia articles as notes (the eval PDFs, CC BY-SA 4.0), processed by the real pipeline:
//   excerpts, embeddings, topics;
// - flashcards for four topics, made by the real model;
// - five of the last six days of review history, one quiz from two days ago, and one weak topic
//   with a practice quiz waiting. So Today shows due cards, a streak, mastery and a weak topic.
//
// The history is made by the app's own services (ReviewService, QuizzesService) on a moved Clock:
// this script runs in its own process (an application context, like `bun run eval`), so moving its
// Clock to "five days ago" never touches the running API's sense of time.
//
// The language models are free tiers (Groq allows 8,000 tokens a minute), so the script pauses
// between model calls. It takes a few minutes; a failed step is logged and skipped.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';

const email = process.env.DEMO_EMAIL?.trim().toLowerCase();
if (!email) {
  console.log('DEMO_EMAIL is not set: no demo account.');
  process.exit(0);
}

// Before the app modules load: its own queue prefix, so the API's workers never take the jobs
// this script causes (and the reverse), and no start-up recovery of the API's documents.
process.env.QUEUE_PREFIX = 'demo-seed';
process.env.INGESTION_RECOVERY = 'off';
const { AppModule } = await import('../app.module.ts');
const { Clock } = await import('../common/clock.ts');
const { UsersService } = await import('../users/users.service.ts');
const { DocumentsService } = await import('../documents/documents.service.ts');
const { IngestionService } = await import('../ingestion/ingestion.service.ts');
const { CardGenerationService } = await import('../cards/card-generation.service.ts');
const { QuizzesService } = await import('../quizzes/quizzes.service.ts');
const { ReviewService } = await import('../review/review.service.ts');
const { PRACTICE_QUEUE } = await import('../quizzes/practice.queue.ts');
const { documents, questions, topics, users: usersTable } = await import('../db/schema.ts');
const { REVIEW_GRADES } = await import('core');
const { getDrizzleToken } = await import('@nestjs/drizzle');
const { getQueueToken } = await import('@nestjs/bullmq');
const { StorageDisk } = await import('@nestjs/storage');
const { PasswordHasher } = await import('@nestjs/authentication');
const { asc, eq } = await import('drizzle-orm');
type Database = import('../db/db.module.ts').Database;
type Queue = import('bullmq').Queue;

const NOTES = [
  { title: 'Cellular respiration', file: 'Cellular_respiration.pdf', cardTopics: 3 },
  { title: 'Photosynthesis', file: 'Photosynthesis.pdf', cardTopics: 1 },
];
const NOTES_DIR = join(import.meta.dirname, '../../eval/documents');
const DAY = 24 * 60 * 60 * 1000;
const REVIEW_DAYS_AGO = [6, 4, 3, 2, 1]; // day 5 skipped: a gap in the activity chart, a 4-day streak
const CARDS_PER_DAY = 10;
const QUIZ_DAYS_AGO = 2;
const MODEL_PAUSE_MS = 30_000; // between model calls, for the free tiers' per-minute limits

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const log = (message: string) => console.log(`[demo] ${message}`);

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
const db = app.get<Database>(getDrizzleToken());
const users = app.get(UsersService);
const docs = app.get(DocumentsService);

// The moved clock: every service in this process asks it for "now".
const clock = app.get(Clock);
const realNow = () => new Date();
let pretend: Date | undefined;
clock.now = () => pretend ?? realNow();
// 4 pm UTC, `daysAgo` days ago: inside that day in every time zone from UTC-12 to UTC+7.
const daysAgo = (days: number) => {
  const midnight = Date.UTC(realNow().getUTCFullYear(), realNow().getUTCMonth(), realNow().getUTCDate());
  return new Date(midnight - days * DAY + 16 * 60 * 60 * 1000);
};

let createdUserId: string | undefined;
let exitCode = 0;
try {
  const existing = await users.findByEmail(email);
  if (existing && !process.argv.includes('--reset')) {
    log(`${email} exists already; nothing to do (--reset starts again).`);
  } else {
    if (existing) await removeUser(existing.id);
    await seed();
  }
} catch (err) {
  exitCode = 1;
  console.error('[demo] failed:', err instanceof Error ? err.message : err);
  // Half a demo is worse than none: remove it, so the next start tries again.
  if (createdUserId) await removeUser(createdUserId).catch(() => undefined);
} finally {
  await app.close();
}
process.exit(exitCode);

async function seed(): Promise<void> {
  const started = Date.now();
  // A random password nobody knows: visitors get in through POST /auth/demo instead.
  const user = await users.create(email!, await app.get(PasswordHasher).hash(randomUUID()));
  createdUserId = user.id;
  log(`created ${email}`);

  // 1. The notes, through the real pipeline (straight to the processing code, like the eval).
  const carded: { id: string; name: string }[] = [];
  for (const [i, note] of NOTES.entries()) {
    if (i > 0) await sleep(MODEL_PAUSE_MS);
    const key = `demo-${randomUUID()}.pdf`;
    await app.get(StorageDisk).put(key, readFileSync(join(NOTES_DIR, note.file)));
    const [row] = await db
      .insert(documents)
      .values({ userId: user.id, title: note.title, source: 'pdf', filePath: key, createdAt: daysAgo(7 - i) })
      .returning();
    await app.get(IngestionService).process(row!.id);
    const docTopics = await db
      .select({ id: topics.id, name: topics.name })
      .from(topics)
      .where(eq(topics.documentId, row!.id))
      .orderBy(asc(topics.position));
    log(`${note.title}: processed, ${docTopics.length} topics`);
    carded.push(...docTopics.slice(0, note.cardTopics));
  }
  if (carded.length === 0) throw new Error('no topics were found (are the language models reachable?)');

  // 2. Flashcards for the first topics.
  for (const topic of carded) {
    await sleep(MODEL_PAUSE_MS);
    try {
      await app.get(CardGenerationService).generate(topic.id);
      log(`cards for "${topic.name}"`);
    } catch (err) {
      await app.get(CardGenerationService).markFailed(topic.id);
      log(`no cards for "${topic.name}": ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 3. Past days of review. One topic is the "weak" one: its cards are mostly forgotten.
  const weak = carded.at(Math.min(2, carded.length - 1))!;
  const review = app.get(ReviewService);
  for (const days of REVIEW_DAYS_AGO) {
    pretend = daysAgo(days);
    const queue = await review.queue(user.id, 'UTC');
    const today = queue.cards.slice(0, CARDS_PER_DAY);
    for (const [i, card] of today.entries()) {
      const grade =
        card.topicId === weak.id
          ? i % 3 === 0
            ? REVIEW_GRADES.hard
            : REVIEW_GRADES.forgot
          : i % 7 === 6
            ? REVIEW_GRADES.easy
            : i % 5 === 4
              ? REVIEW_GRADES.hard
              : REVIEW_GRADES.good;
      await review.review(user.id, card.id, grade, 'UTC');
    }
    log(`${days} day(s) ago: reviewed ${today.length} cards`);

    // 4. A quiz on a strong topic and the weak one, answered that day: right on the first,
    // wrong on the weak one (so its mastery drops below 0.6 and a practice quiz is asked for).
    if (days === QUIZ_DAYS_AGO) await takeQuiz(user.id, carded[0]!, weak);
  }
  pretend = undefined;

  // 5. Wrong answers on the weak topic queued a practice quiz job (in this script's own queue);
  // this process's worker makes it. Wait for that before closing.
  await drain(app.get<Queue>(getQueueToken(PRACTICE_QUEUE)));
  log(`done in ${Math.round((Date.now() - started) / 1000)} s`);
}

async function takeQuiz(userId: string, strong: { id: string; name: string }, weak: { id: string; name: string }): Promise<void> {
  const ids = strong.id === weak.id ? [strong.id] : [strong.id, weak.id];
  await sleep(MODEL_PAUSE_MS);
  try {
    const quiz = await app.get(QuizzesService).create(userId, ids);
    // The right answers, straight from the table (the API hides them until a question is answered).
    const rows = await db
      .select({ id: questions.id, topicId: questions.topicId, correctIndex: questions.correctIndex, options: questions.options })
      .from(questions)
      .where(eq(questions.quizId, quiz.id));
    for (const q of rows) {
      const wrong = (q.correctIndex + 1) % q.options.length;
      await app.get(QuizzesService).answer(userId, quiz.id, { questionId: q.id, chosenIndex: q.topicId === weak.id ? wrong : q.correctIndex });
    }
    log(`quiz on "${strong.name}" and "${weak.name}": ${rows.length} questions answered`);
  } catch (err) {
    log(`no quiz: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// Waits (up to 3 minutes) until the practice queue has nothing waiting or running.
async function drain(queue: Queue): Promise<void> {
  for (let waited = 0; waited < 180_000; waited += 2000) {
    const counts = await queue.getJobCounts('waiting', 'active', 'delayed', 'prioritized');
    if (Object.values(counts).every((n) => n === 0)) return;
    await sleep(2000);
  }
  log('practice quiz still being made after 3 minutes; leaving it');
}

async function removeUser(userId: string): Promise<void> {
  // DocumentsService.remove also deletes the stored file; the rest goes with the user (cascade).
  const owned = await db.select({ id: documents.id }).from(documents).where(eq(documents.userId, userId));
  for (const doc of owned) await docs.remove(userId, doc.id);
  await db.delete(usersTable).where(eq(usersTable.id, userId));
  log(`removed the old demo account (${owned.length} documents)`);
}

