// Search evaluation (NFR-2): bun run eval [--reingest]
//
// Asks every question in questions.json and checks whether the page that answers it is among the
// top 5 search results, after each stage of search (vector, keyword, both fused, reranked). Prints
// hit rate@5 (the SRS target: at least 80%), hit rate@1 and MRR per stage, the misses, the
// reranking time, and the reranker's best score for answerable and not-in-notes questions (the gate).
// RERANKER_MODEL=<hugging face id> bun run eval compares another reranker.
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
const { RerankerService } = await import('../src/embeddings/reranker.service.ts');
const { NOT_IN_NOTES_SCORE } = await import('../src/rag/chat.service.ts');
const { documents } = await import('../src/db/schema.ts');
const { getDrizzleToken } = await import('@nestjs/drizzle');
const { StorageDisk } = await import('@nestjs/storage');
const { PasswordHasher } = await import('@nestjs/authentication');
const { and, eq } = await import('drizzle-orm');
type Database = import('../src/db/db.module.ts').Database;
type SearchHit = import('../src/rag/search.service.ts').SearchHit;

const EVAL_EMAIL = 'eval@studybuddy.local';
const DOCUMENTS = { Entropy: 'Entropy.pdf', Photosynthesis: 'Photosynthesis.pdf', 'Cellular respiration': 'Cellular_respiration.pdf' };
const TOP = 5;

const questionsSchema = z.object({
  answerable: z.array(
    z.object({ id: z.string(), document: z.enum(Object.keys(DOCUMENTS) as [string, ...string[]]), question: z.string(), pages: z.array(z.number().int()) }),
  ),
  // Near misses: the notes are about the subject but do not say this. The model must refuse.
  notInNotes: z.array(z.object({ id: z.string(), question: z.string() })),
  // Nothing to do with the notes. The gate must refuse these without calling the model.
  unrelated: z.array(z.object({ id: z.string(), question: z.string() })),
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

  // 3. Every question through each stage of search. One at a time: the reranker's time per
  // question is part of the report, and parallel runs would share the CPU.
  type Ranked = { documentTitle: string; pageStart: number; pageEnd: number };
  const overlaps = (hit: Ranked, pages: number[]) => pages.some((p) => p >= hit.pageStart && p <= hit.pageEnd);
  const reranker = app.get(RerankerService);
  await reranker.score('warm up', ['load the model before timing']);
  const rerankMs: number[] = [];
  const run = async (question: string) => {
    const { vector, keyword, fused } = await search.candidates(user.id, question);
    const started = performance.now();
    const reranked = await search.rerank(question, fused);
    rerankMs.push(performance.now() - started);
    return { vector, keyword, fused, reranked };
  };
  const STAGES = ['vector', 'keyword', 'fused', 'reranked'] as const;
  type Result = (typeof questions.answerable)[number] & { rank: Record<(typeof STAGES)[number], number>; best?: SearchHit; candidates: number };
  const results: Result[] = [];
  for (const q of questions.answerable) {
    const lists = await run(q.question);
    // Per stage: where is the first result from the right document and page? -1 = not found.
    const rank = Object.fromEntries(
      STAGES.map((stage) => [stage, (lists[stage] as Ranked[]).findIndex((h) => h.documentTitle === q.document && overlaps(h, q.pages))]),
    ) as Record<(typeof STAGES)[number], number>;
    results.push({ ...q, rank, best: lists.reranked[0], candidates: lists.fused.length });
  }
  // 4. The questions the notes do not answer: how sure is the reranker about its best excerpt anyway?
  const bestScores = async (list: { id: string; question: string }[]) => {
    const out: { id: string; question: string; score: number }[] = [];
    for (const q of list) out.push({ ...q, score: (await run(q.question)).reranked[0]?.score ?? 0 });
    return out;
  };
  const offTopic = await bestScores(questions.notInNotes);
  const unrelated = await bestScores(questions.unrelated);

  // Report.
  const n = results.length;
  const pct = (count: number) => `${((100 * count) / n).toFixed(0)}% (${count}/${n})`;
  console.log(`\n${n} questions, ${reranker.modelId}, ${Math.round(results.reduce((s, r) => s + r.candidates, 0) / n)} candidates per question on average`);
  for (const stage of STAGES) {
    const hitAt = (k: number) => results.filter((r) => r.rank[stage] >= 0 && r.rank[stage] < k).length;
    // MRR (mean reciprocal rank): 1 for a first-place hit, 1/2 for second... 0 if not found.
    const mrr = results.reduce((sum, r) => sum + (r.rank[stage] >= 0 ? 1 / (r.rank[stage] + 1) : 0), 0) / n;
    console.log(`  ${stage.padEnd(9)} hit rate@${TOP}: ${pct(hitAt(TOP)).padEnd(12)} hit rate@1: ${pct(hitAt(1)).padEnd(12)} MRR: ${mrr.toFixed(2)}`);
  }
  for (const title of Object.keys(DOCUMENTS)) {
    const own = results.filter((r) => r.document === title);
    console.log(`  ${title}: ${own.filter((r) => r.rank.reranked >= 0 && r.rank.reranked < TOP).length}/${own.length} after reranking`);
  }
  const misses = results.filter((r) => r.rank.reranked < 0 || r.rank.reranked >= TOP);
  if (misses.length) console.log(`\nMissed after reranking (not in the top ${TOP}):`);
  for (const r of misses) {
    const where = r.rank.reranked < 0 ? 'not in the reranked top 10' : `rank ${r.rank.reranked + 1}`;
    console.log(`  ${r.id} ${where}: "${r.question}" wants ${r.document} p.${r.pages.join(',')}; got ${r.best?.documentTitle} p.${r.best?.pageStart}-${r.best?.pageEnd}`);
  }

  const summary = (values: number[], digits = 3) => {
    const s = [...values].sort((a, b) => a - b);
    return `min ${s[0]!.toFixed(digits)}  median ${s[Math.floor(s.length / 2)]!.toFixed(digits)}  max ${s.at(-1)!.toFixed(digits)}`;
  };
  console.log(`\nReranking time per question (ms): ${summary(rerankMs, 0)}`);
  // The gate: answerable questions should score clearly higher than the rest.
  console.log('\nReranker score of the best result (higher = surer it answers):');
  console.log(`  answerable:   ${summary(results.map((r) => r.best?.score ?? 0))}`);
  const low = [...results].sort((a, b) => (a.best?.score ?? 0) - (b.best?.score ?? 0)).slice(0, 5);
  for (const r of low) console.log(`    ${r.id} ${(r.best?.score ?? 0).toFixed(3)} "${r.question}"`);
  console.log(`  not in notes: ${summary(offTopic.map((q) => q.score))}`);
  for (const q of offTopic) console.log(`    ${q.id} ${q.score.toFixed(3)} "${q.question}"`);
  console.log(`  unrelated:    ${summary(unrelated.map((q) => q.score))}`);

  // The gate (ChatService): below NOT_IN_NOTES_SCORE, no model call. It must never refuse an
  // answerable question, and should refuse every unrelated one. Near misses are the model's job.
  const refused = (scores: number[]) => `${scores.filter((s) => s < NOT_IN_NOTES_SCORE).length}/${scores.length}`;
  console.log(`\nGate (score < ${NOT_IN_NOTES_SCORE}) refuses: unrelated ${refused(unrelated.map((q) => q.score))} (want all), ` +
    `answerable ${refused(results.map((r) => r.best?.score ?? 0))} (want 0), near misses ${refused(offTopic.map((q) => q.score))} (left to the model)`);
} finally {
  await app.close();
}
