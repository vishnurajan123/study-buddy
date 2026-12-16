import { eq } from 'drizzle-orm';
import type { TopicMasteryDto } from 'core';
import type { Tx } from '../db/db.module.ts';
import { topics } from '../db/schema.ts';
import { isWeak, nextMastery } from './mastery.ts';

// Moves a topic's mastery after one answer (FR-20): a card review or a quiz answer. Called inside
// the transaction that saves the answer, so both are saved or neither is.
//
// FOR UPDATE locks the topic row until the transaction ends. Without it, two answers at the same
// moment (a quiz in one tab, a review in another) would both read 0.5 and both write their own
// result: one answer would be lost (a "lost update"). With it, the second waits, then reads the
// first one's result. The formula stays in one place, mastery.ts, instead of being copied into SQL.
export async function recordAnswer(tx: Tx, topicId: string, correct: boolean): Promise<TopicMasteryDto> {
  const [topic] = await tx
    .select({ mastery: topics.mastery, answerCount: topics.answerCount })
    .from(topics)
    .where(eq(topics.id, topicId))
    .for('update');
  if (!topic) throw new Error(`Topic ${topicId} not found`); // callers have just checked it exists
  const mastery = nextMastery(topic.mastery, correct);
  const answerCount = topic.answerCount + 1;
  await tx.update(topics).set({ mastery, answerCount }).where(eq(topics.id, topicId));
  return { topicId, mastery, answerCount, weak: isWeak(mastery, answerCount) };
}
