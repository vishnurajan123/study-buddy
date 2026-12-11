// Search evaluation (NFR-2): bun run eval [--reingest]
//
// Asks every question in questions.json and checks whether the page that answers it is among the
// top 5 search results. Prints hit rate@5 (the SRS target: at least 80%), hit rate@1 and MRR, the
// misses, and how close the best result is for questions the notes do not answer.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { z } from 'zod';

// Before the app modules load (hence the dynamic imports below): our own queue prefix, so the dev
// server's worker never sees our jobs and we never pick up theirs, and no boot-time recovery.
process.env.QUEUE_PREFIX = 'eval';
process.env.INGESTION_RECOVERY = 'off';
const { AppModule } = await import('../src/app.module.ts');
const { UsersService } = await import('../src/users/users.service.ts');
const { IngestionService } = await import('../src/ingestion/ingestion.service.ts');
const { SearchService } = await import('../src/rag/search.service.ts');
const { documents } = await import('../src/db/schema.ts');
const { getDrizzleToken } = await import('@nestjs/drizzle');
const { StorageDisk } = await import('@nestjs/storage');
const { PasswordHasher } = await import('@nestjs/authentication');
const { and, eq } = await import('drizzle-orm');
type Database = import('../src/db/db.module.ts').Database;

const EVAL_EMAIL = 'eval@studybuddy.local';
const DOCUMENTS = { Entropy: 'Entropy.pdf', Photosynthesis: 'Photosynthesis.pdf', 'Cellular respiration': 'Cellular_respiration.pdf' };
const TOP = 5;

const questionsSchema = z.object({
  answerable: z.array(
    z.object({ id: z.string(), document: z.enum(Object.keys(DOCUMENTS) as [string, ...string[]]), question: z.string(), pages: z.array(z.number().int()) }),
  ),
  notInNotes: z.array(z.object({ id: z.string(), question: z.string() })),
});
const questions = questionsSchema.parse(JSON.parse(readFileSync(join(import.meta.dirname, 'questions.json'), 'utf8')));

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
try {
  const db = app.get<Database>(getDrizzleToken());
  const users = app.get(UsersService);
  const search = app.get(SearchService);

  // 1. The eval user: a random password nobody knows, so it can never log in.
  const user =
    (await users.findByEmail(EVAL_EMAIL)) ?? (await users.create(EVAL_EMAIL, await app.get(PasswordHasher).hash(randomUUID())));

  // 2. Its documents: processed once and kept; --reingest after changing chunking or embeddings.
  const reingest = process.argv.includes('--reingest');
  for (const [title, file] of Object.entries(DOCUMENTS)) {
    const owned = and(eq(documents.userId, user.id), eq(documents.title, title));
    const [existing] = await db.select().from(documents).where(owned);
    if (existing?.status === 'ready' && !reingest) continue;
    if (existing) {
      await db.delete(documents).where(eq(documents.id, existing.id));
      await app.get(StorageDisk).delete(existing.filePath);
    }
    const key = `eval-${randomUUID()}.pdf`;
    await app.get(StorageDisk).put(key, readFileSync(join(import.meta.dirname, 'documents', file)));
    const [row] = await db.insert(documents).values({ userId: user.id, title, source: 'pdf', filePath: key }).returning();
    const started = Date.now();
    // Straight to the processing code, without the queue: this script waits for it anyway.
    await app.get(IngestionService).process(row!.id);
    const [done] = await db.select().from(documents).where(eq(documents.id, row!.id));
    if (done?.status !== 'ready') throw new Error(`${title} did not process: ${done?.error}`);
    console.log(`Processed ${title}: ${done.pageCount} pages in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  }

  // 3. The answerable questions: where is the first result from the right document and page?
  const overlaps = (hit: { pageStart: number; pageEnd: number }, pages: number[]) =>
    pages.some((p) => p >= hit.pageStart && p <= hit.pageEnd);
  const results = await Promise.all(
    questions.answerable.map(async (q) => {
      const hits = await search.search(user.id, q.question);
      const rank = hits.findIndex((h) => h.documentTitle === q.document && overlaps(h, q.pages)); // -1 = not found
      return { ...q, rank, best: hits[0] };
    }),
  );

  // 4. The questions the notes do not answer: how close is the best result anyway?
  const offTopic = await Promise.all(
    questions.notInNotes.map(async (q) => {
      const [best] = await search.search(user.id, q.question);
      return { ...q, distance: best?.distance ?? 2 };
    }),
  );

  // Report.
  const n = results.length;
  const pct = (count: number) => `${((100 * count) / n).toFixed(0)}% (${count}/${n})`;
  const hitAt = (k: number) => results.filter((r) => r.rank >= 0 && r.rank < k).length;
  // MRR (mean reciprocal rank): 1 for a first-place hit, 1/2 for second... 0 if not found in the results.
  const mrr = results.reduce((sum, r) => sum + (r.rank >= 0 ? 1 / (r.rank + 1) : 0), 0) / n;
  console.log(`\nhit rate@${TOP}: ${pct(hitAt(TOP))}   hit rate@1: ${pct(hitAt(1))}   MRR: ${mrr.toFixed(2)}`);
  for (const title of Object.keys(DOCUMENTS)) {
    const own = results.filter((r) => r.document === title);
    const found = own.filter((r) => r.rank >= 0 && r.rank < TOP).length;
    console.log(`  ${title}: ${found}/${own.length}`);
  }
  const misses = results.filter((r) => r.rank < 0 || r.rank >= TOP);
  if (misses.length) console.log(`\nMissed (not in the top ${TOP}):`);
  for (const r of misses) {
    const where = r.rank < 0 ? 'not in the top 20' : `rank ${r.rank + 1}`;
    console.log(`  ${r.id} ${where}: "${r.question}" wants ${r.document} p.${r.pages.join(',')}; got ${r.best?.documentTitle} p.${r.best?.pageStart}-${r.best?.pageEnd}`);
  }

  // The distance of the best result: answerable questions should be clearly closer than the rest.
  const summary = (values: number[]) => {
    const s = [...values].sort((a, b) => a - b);
    return `min ${s[0]!.toFixed(3)}  median ${s[Math.floor(s.length / 2)]!.toFixed(3)}  max ${s.at(-1)!.toFixed(3)}`;
  };
  console.log('\nDistance of the best result (lower = closer):');
  console.log(`  answerable:   ${summary(results.map((r) => r.best?.distance ?? 2))}`);
  console.log(`  not in notes: ${summary(offTopic.map((q) => q.distance))}`);
  for (const q of offTopic) console.log(`    ${q.id} ${q.distance.toFixed(3)} "${q.question}"`);
} finally {
  await app.close();
}
